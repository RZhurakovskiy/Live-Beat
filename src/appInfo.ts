import { requireOptionalNativeModule } from 'expo';
import appConfig from '../app.json';

type ApplicationInfo = Pick<typeof import('expo-application'), 'nativeApplicationVersion' | 'nativeBuildVersion'>;

/** Старая сборка dev-клиента может запускать код до установки нативного модуля. */
const application = requireOptionalNativeModule<ApplicationInfo>('ExpoApplication');

export const appVersion = application?.nativeApplicationVersion ?? appConfig.expo.version;
export const appBuildNumber = application?.nativeBuildVersion;
