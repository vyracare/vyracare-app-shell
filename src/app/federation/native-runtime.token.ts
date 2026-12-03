import { InjectionToken } from '@angular/core';
import type { NativeFederationResult } from '@angular-architects/native-federation';

export const NATIVE_FEDERATION = new InjectionToken<NativeFederationResult>('native-federation');
