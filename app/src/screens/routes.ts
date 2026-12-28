import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type Routes = {
  Welcome: undefined;
  Spaces: undefined;
  Settings: undefined;
  /** `rescan` is the room being scanned again. */
  Scan: { space: string; rescan?: string };
  /** Whole house: rooms save themselves as the person walks. */
  Walk: { space: string };
  Home: { space: string };
  Room: { space: string; room: string };
  Export: { space: string; design?: boolean };
  Redesign: { space: string };
};
export type Props<R extends keyof Routes> = NativeStackScreenProps<Routes, R>;
