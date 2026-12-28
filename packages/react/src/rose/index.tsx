import { createRoseStudyHost, type RoseStudyHost } from "@lc/three/rose";
import { useThree, type RootState } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Group } from "three";

export type RoseStudyProps = Readonly<{
  seed?: 1234;
  bloom?: 0 | 0.5 | 1;
}>;

const selectInvalidate = (state: RootState) => state.invalidate;

/** Displays one authored Rose pose inside a caller-owned R3F Canvas. */
export function RoseStudy({ seed = 1234, bloom = 1 }: RoseStudyProps) {
  const group = useRef<Group>(null);
  const study = useRef<RoseStudyHost | null>(null);
  const invalidate = useThree(selectInvalidate);

  // Pose changes update the host; only a new mount or seed replaces it.
  useLayoutEffect(() => {
    return () => {
      const current = study.current;
      study.current = null;
      current?.dispose();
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

  return <group ref={group} dispose={null} />;
}
