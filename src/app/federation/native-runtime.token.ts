import { InjectionToken } from '@angular/core';
import type { NativeFederationResult } from '@angular-architects/native-federation';

/** Present only in the additive Native Federation bootstrap. */
export const NATIVE_FEDERATION = new InjectionToken<NativeFederationResult>('native-federation');
