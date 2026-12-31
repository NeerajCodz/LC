import { RoseStudy, type RoseStudyProps } from "@lc/react/rose";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import * as React from "react";
import { createRoot } from "react-dom/client";

type Bloom = NonNullable<RoseStudyProps["bloom"]>;
type Request = Readonly<{ bloom: Bloom; mounted: boolean }>;
type Frame = Readonly<{ request: Request; calls: number; triangles: number }>;

const keys = [
  { bloom: 0, label: "Bud (0)" },
  { bloom: 0.5, label: "Half-open (0.5)" },
  { bloom: 1, label: "Open (1)" },
] as const;
const cameraOptions = {
  position: [0.29, 0.29, 0.41] as [number, number, number],
  fov: 38,
  near: 0.02,
  far: 4,
};
const rendererOptions = { preserveDrawingBuffer: true };

function configureCanvas({ gl, camera }: RootState) {
  camera.lookAt(0, 0.145, 0);
  gl.domElement.setAttribute("role", "img");
  gl.domElement.setAttribute("aria-label", "Rendered rose study, seed 1234");
}

function ObserveFrame({
  request,
  onFrame,
}: {
  request: Request;
  onFrame: (frame: Frame) => void;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const reported = React.useRef<Request | null>(null);
  React.useLayoutEffect(invalidate, [invalidate, request]);

  // Positive priority owns this frame so the report observes the finished draw.
  useFrame(({ camera, gl, scene }) => {
    gl.render(scene, camera);
    const { calls, triangles } = gl.info.render;
    const canvas = gl.domElement;
    if (
      reported.current === request ||
      !canvas.isConnected ||
      !canvas.width ||
      !canvas.height ||
      (request.mounted ? triangles === 0 : calls !== 0)
    ) {
      return;
    }
    reported.current = request;
    onFrame({ request, calls, triangles });
  }, 1);

  return null;
}

function App() {
  const [request, setRequest] = React.useState<Request>({
    bloom: 0,
    mounted: true,
  });
  const [frame, setFrame] = React.useState<Frame | null>(null);
  const observed = frame?.request === request ? frame : null;
  const status = !observed ? "waiting" : observed.calls ? "rendered" : "empty";

  function selectBloom(bloom: Bloom) {
    setRequest((current) =>
      current.bloom === bloom ? current : { ...current, bloom },
    );
  }

  return (
    <main>
      <h1>Private rose study</h1>
      <p>Seed 1234 · three authored poses</p>
      <div className="controls" role="group" aria-label="Exact bloom poses">
        {keys.map(({ bloom, label }) => (
          <button
            key={bloom}
            type="button"
            data-bloom={bloom}
            aria-pressed={request.bloom === bloom}
            aria-controls="rose-canvas-region"
            onClick={() => selectBloom(bloom)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        id="rose-toggle"
        type="button"
        aria-controls="rose-canvas-region"
        onClick={() =>
          setRequest((current) => ({ ...current, mounted: !current.mounted }))
        }
      >
        {request.mounted ? "Unmount rose" : "Remount rose"}
      </button>
      <section id="rose-canvas-region" aria-label="Rose study canvas">
        <Canvas
          camera={cameraOptions}
          gl={rendererOptions}
          dpr={1}
          frameloop="demand"
          fallback={<p>WebGL is required to render this rose study.</p>}
          onCreated={configureCanvas}
        >
          <color attach="background" args={["#eee9e4"]} />
          <hemisphereLight args={["#fff6ea", "#ada9a1", 2]} />
          <directionalLight position={[0.25, 0.6, 0.45]} intensity={2.5} />
          {request.mounted ? (
            <RoseStudy seed={1234} bloom={request.bloom} />
          ) : null}
          <ObserveFrame request={request} onFrame={setFrame} />
        </Canvas>
      </section>
      <output
        id="rose-progress"
        aria-label="Rose canvas progress"
        data-state={status}
        data-draw-calls={observed?.calls}
        data-triangles={observed?.triangles}
      >
        {status === "waiting"
          ? "Waiting for a canvas frame."
          : status === "rendered"
            ? `Rendered bloom ${request.bloom}.`
            : "Canvas cleared; rose unmounted."}
      </output>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
