import { expect, test } from "@playwright/test";
import legacyField from "../evidence/tickets/MAT-002/legacy-field-diff.json";
import { expectScreenshotFlower } from "./pixel-content";

const modes = ["disabled", "no adapter", "rejected"] as const;
type Mode = (typeof modes)[number];
type AdapterAttempt = "pending" | "null" | "rejected";
type AtlasStorage = {
  levels: number;
  internalFormat: number;
  width: number;
  height: number;
};
type AtlasUpload = {
  calls: number;
  x: unknown;
  y: unknown;
  width: unknown;
  height: unknown;
  format: unknown;
  type: unknown;
  sourceByteLength: number | null;
  sourceOffset: unknown;
};
type AtlasObservation = {
  context: number;
  sampledTextures: number;
  storage: AtlasStorage | null;
  upload: AtlasUpload | null;
  readback: { byteLength: number; sha256: string } | null;
};
type ProbeWindow = typeof window & {
  lcBakeProbe: { attempts: AdapterAttempt[]; release(): void };
};
type ProbeCanvas = HTMLCanvasElement & {
  lcReadTissueAtlas(): Promise<AtlasObservation>;
};

type ProbeOptions = { mode: Mode; size: 512 | 1024 };
function installFallbackProbe({ mode, size }: ProbeOptions) {
  const attempts: AdapterAttempt[] = [];
  let release: (() => void) | undefined;
  (window as ProbeWindow).lcBakeProbe = {
    attempts,
    release() {
      if (!release) throw new Error("No adapter request is held");
      release();
    },
  };
  Object.defineProperties(navigator, {
    hardwareConcurrency: { configurable: true, value: size === 512 ? 2 : 8 },
    deviceMemory: { configurable: true, value: 8 },
    gpu: {
      configurable: true,
      value:
        mode === "disabled"
          ? undefined
          : {
              requestAdapter() {
                const index = attempts.push("pending") - 1;
                if (mode === "no adapter") {
                  attempts[index] = "null";
                  return Promise.resolve(null);
                }
                const rejection = () => {
                  attempts[index] = "rejected";
                  return new Error("Controlled adapter rejection");
                };
                if (index > 0) return Promise.reject(rejection());
                const { promise, reject } = Promise.withResolvers<never>();
                release = () => reject(rejection());
                return promise;
              },
            },
    },
  });

  const contexts = new WeakSet<WebGL2RenderingContext>();
  let contextCount = 0;
  HTMLCanvasElement.prototype.getContext = new Proxy(
    HTMLCanvasElement.prototype.getContext,
    {
      apply(native, canvas: HTMLCanvasElement, args) {
        const result = Reflect.apply(native, canvas, args);
        if (
          result &&
          args[0] === "webgl2" &&
          canvas.matches(".flower-canvas canvas")
        ) {
          const gl = result as WebGL2RenderingContext;
          if (!contexts.has(gl)) {
            contexts.add(gl);
            instrument(gl, canvas, ++contextCount);
          }
        }
        return result;
      },
    },
  );

  function instrument(
    gl: WebGL2RenderingContext,
    canvas: HTMLCanvasElement,
    context: number,
  ) {
    const allocations = new WeakMap<WebGLTexture, AtlasStorage>();
    const uploads = new WeakMap<WebGLTexture, AtlasUpload>();
    const sampled = new Set<WebGLTexture | null>();
    const bound2D = new Map<number, WebGLTexture | null>();
    const samplers = new WeakMap<WebGLProgram, WebGLUniformLocation>();
    const samplerUnits = new WeakMap<WebGLUniformLocation, number>();
    let activeUnit: number = gl.TEXTURE0;
    let currentProgram: WebGLProgram | null = null;
    const boundTexture = () =>
      gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;

    const storage = gl.texStorage2D;
    gl.texStorage2D = (target, levels, internalFormat, width, height) => {
      storage.call(gl, target, levels, internalFormat, width, height);
      if (target !== gl.TEXTURE_2D) return;
      const texture = boundTexture();
      if (texture)
        allocations.set(texture, { levels, internalFormat, width, height });
    };
    gl.texSubImage2D = new Proxy(gl.texSubImage2D, {
      apply(native, receiver, args: unknown[]) {
        Reflect.apply(native, receiver, args);
        const [
          target,
          level,
          x,
          y,
          width,
          height,
          format,
          type,
          data,
          sourceOffset = 0,
        ] = args;
        if (target !== gl.TEXTURE_2D || level !== 0) return;
        const texture = boundTexture();
        if (!texture) return;
        uploads.set(texture, {
          calls: (uploads.get(texture)?.calls ?? 0) + 1,
          x,
          y,
          width,
          height,
          format,
          type,
          sourceByteLength: data instanceof Uint8Array ? data.byteLength : null,
          sourceOffset,
        });
      },
    });

    const getLocation = gl.getUniformLocation;
    gl.getUniformLocation = (program, name) => {
      const location = getLocation.call(gl, program, name);
      if (name === "uTissueAtlas" && location) samplers.set(program, location);
      return location;
    };
    const setUniform = gl.uniform1i;
    gl.uniform1i = (location, unit) => {
      setUniform.call(gl, location, unit);
      if (
        currentProgram &&
        location &&
        samplers.get(currentProgram) === location
      )
        samplerUnits.set(location, unit);
    };
    const useProgram = gl.useProgram;
    gl.useProgram = (program) => {
      useProgram.call(gl, program);
      currentProgram = program;
    };
    const activeTexture = gl.activeTexture;
    gl.activeTexture = (unit) => {
      activeTexture.call(gl, unit);
      activeUnit = unit;
    };
    const bindTexture = gl.bindTexture;
    gl.bindTexture = (target, texture) => {
      bindTexture.call(gl, target, texture);
      if (target === gl.TEXTURE_2D) bound2D.set(activeUnit, texture);
    };

    // r185 uploads DataTexture storage and texels after assigning the sampler.
    // Wait until a draw, when every sampler is bound, and confirm the native
    // sampler's unit and texture object rather than selecting by dimensions.
    for (const method of [
      "drawArrays",
      "drawArraysInstanced",
      "drawElements",
      "drawElementsInstanced",
    ] as const) {
      Reflect.set(
        gl,
        method,
        new Proxy(gl[method], {
          apply(native, receiver, args) {
            Reflect.apply(native, receiver, args);
            if (!currentProgram) return;
            const location = samplers.get(currentProgram);
            if (!location) return;
            const unit = samplerUnits.get(location) ?? 0;
            const tracked = bound2D.get(gl.TEXTURE0 + unit) ?? null;
            if (sampled.has(tracked)) return;
            const nativeUnit = gl.getUniform(
              currentProgram,
              location,
            ) as number;
            activeTexture.call(gl, gl.TEXTURE0 + nativeUnit);
            try {
              const texture = boundTexture();
              if (texture !== tracked || nativeUnit !== unit)
                throw new Error(
                  "Native uTissueAtlas binding differs from tracked binding",
                );
              sampled.add(texture);
            } finally {
              activeTexture.call(gl, activeUnit);
            }
          },
        }),
      );
    }

    (canvas as ProbeCanvas).lcReadTissueAtlas = async () => {
      const texture = sampled.size === 1 ? sampled.values().next().value : null;
      const storage = (texture && allocations.get(texture)) || null;
      const upload = (texture && uploads.get(texture)) || null;
      const observation = {
        context,
        sampledTextures: sampled.size,
        storage,
        upload,
      };
      if (!texture || !storage || !upload)
        return { ...observation, readback: null };

      // Read the sampled texture itself, not the array handed to the driver.
      // A temporary READ framebuffer leaves Three's draw framebuffer alone.
      const { width, height } = storage;
      const bytes = new Uint8Array(width * height * 4);
      const previous = gl.getParameter(
        gl.READ_FRAMEBUFFER_BINDING,
      ) as WebGLFramebuffer | null;
      const framebuffer = gl.createFramebuffer();
      if (!framebuffer)
        throw new Error("Could not create tissue read framebuffer");
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(
          gl.READ_FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          texture,
          0,
        );
        const status = gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE)
          throw new Error(
            `uTissueAtlas read framebuffer incomplete: ${status}`,
          );
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
        gl.deleteFramebuffer(framebuffer);
      }
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      return { ...observation, readback: { byteLength: bytes.length, sha256 } };
    };
  }
}

for (const mode of modes) {
  test(`first specimen pixels do not depend on ${mode} WebGPU`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const size = info.project.use.isMobile ? 512 : 1024;
    const byteLength = size * size * 4;
    expect(legacyField.identity).toBe("lc.v1.tissue-fallback/1");
    await page.addInitScript<ProbeOptions>(installFallbackProbe, {
      mode,
      size,
    });
    const attempts = () =>
      page.evaluate(() => (window as ProbeWindow).lcBakeProbe.attempts);

    await page.goto("/flower/rose/");
    const canvas = page.locator(".flower-canvas canvas");
    const expectFallback = async () => {
      await expect(canvas).toHaveAttribute("data-surface-detail", "webgl");
      await expect(canvas).toHaveAttribute("data-lighting-backend", "webgl");
      await expect(page.locator(".bloom-loader--overlay")).toHaveCount(0);
    };
    const observe = async (
      phase: string,
      expectedAttempts: AdapterAttempt[],
    ) => {
      const atlas = await canvas.evaluate((node) =>
        (node as ProbeCanvas).lcReadTissueAtlas(),
      );
      const adapterAttempts = await attempts();
      await info.attach(`fallback-atlas-${phase}`, {
        body: JSON.stringify({
          identity: legacyField.identity,
          sampler: "uTissueAtlas",
          mode,
          phase,
          adapterAttempts,
          ...atlas,
        }),
        contentType: "application/json",
      });
      expect(adapterAttempts).toEqual(expectedAttempts);
      expect(atlas.sampledTextures).toBe(1);
      expect(atlas.storage).toEqual({
        width: size,
        height: size,
        levels: Math.log2(size) + 1,
        internalFormat: 0x8058, // RGBA8
      });
      expect(atlas.upload).toEqual({
        calls: 1,
        x: 0,
        y: 0,
        width: size,
        height: size,
        format: 0x1908, // RGBA
        type: 0x1401, // UNSIGNED_BYTE
        sourceByteLength: byteLength,
        sourceOffset: 0,
      });
      expect(atlas.readback).toEqual({
        byteLength,
        sha256: legacyField.sha256BySize[size],
      });
      return atlas.context;
    };

    await expectFallback();
    const settled: AdapterAttempt[] =
      mode === "disabled"
        ? []
        : mode === "no adapter"
          ? ["null", "null"]
          : ["rejected", "rejected"];
    const first: AdapterAttempt[] = mode === "rejected" ? ["pending"] : settled;
    await expect.poll(attempts).toEqual(first);
    const pixels = await canvas.screenshot();
    await expectScreenshotFlower(canvas, pixels, 0.01);
    await info.attach("fallback-first-frame", {
      body: pixels,
      contentType: "image/png",
    });
    const firstContext = await observe("first", first);

    if (mode === "rejected") {
      await page.evaluate(() => (window as ProbeWindow).lcBakeProbe.release());
      await expect.poll(attempts).toEqual(settled);
      await expectFallback();
      expect(await observe("after-rejection", settled)).toBe(firstContext);
    }

    await canvas.evaluate((node) => {
      const context = (node as HTMLCanvasElement).getContext("webgl2")!;
      context.getExtension("WEBGL_lose_context")!.loseContext();
    });
    await page
      .locator(".experience")
      .getByRole("button", { name: "Try 3D again" })
      .click();
    await expectFallback();
    await expectScreenshotFlower(canvas, await canvas.screenshot(), 0.01);
    expect(await observe("recovered", settled)).not.toBe(firstContext);
    expect(errors).toEqual([]);
  });
}
