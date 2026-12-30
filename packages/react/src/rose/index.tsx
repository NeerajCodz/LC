import {
  createRoseStudyHost,
  type RoseOrganView,
  type RoseStudyHost,
} from "@lc/three/rose";
import { useThree, type RootState } from "@react-three/fiber";
import { useEffectEvent, useLayoutEffect, useRef } from "react";
import type { Group } from "three";

export type { RoseOrganView };

export type RoseStudyProps = Readonly<{
  seed?: 1234;
  bloom?: 0 | 0.5 | 1;
  /** Reports the installed pose, not frame readiness, and clears on teardown. */
  onOrganViewChange?: (view: RoseOrganView | null) => void;
}>;

const selectInvalidate = (state: RootState) => state.invalidate;

/** Displays one authored Rose pose inside a caller-owned R3F Canvas. */
export function RoseStudy({
  seed = 1234,
  bloom = 1,
  onOrganViewChange,
}: RoseStudyProps) {
  const group = useRef<Group>(null);
  const study = useRef<RoseStudyHost | null>(null);
  const invalidate = useThree(selectInvalidate);
  const observeOrganView = onOrganViewChange !== undefined;
  const publishOrganView = useEffectEvent((view: RoseOrganView | null) => {
    onOrganViewChange?.(view);
  });

  // Pose changes update the host; only a new mount or seed replaces it.
  useLayoutEffect(() => {
    return () => {
      const current = study.current;
      study.current = null;
      if (!current) return;
      current.dispose();
      publishOrganView(null);
    };
  }, [seed]);

  useLayoutEffect(() => {
    const current = study.current;
    if (current?.bloom === bloom) return;
    if (current === null) {
      const host = createRoseStudyHost({ seed, bloom });
      host.attach(group.current!);
      study.current = host;
    } else {
      current.setBloom(bloom);
    }
    invalidate();
  }, [seed, bloom, invalidate]);

  useLayoutEffect(() => {
    const current = study.current;
    if (observeOrganView && current?.bloom === bloom) {
      publishOrganView(current.organView);
    }
  }, [seed, bloom, observeOrganView]);

  return <group ref={group} dispose={null} />;
}
