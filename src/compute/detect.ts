export interface DeviceInfo {
  gpu: boolean;
  gpuName: string;
  cores: number;
  mobile: boolean;
  platform: string;
}

export async function detectDevice(): Promise<DeviceInfo> {
  let gpu = false;
  let gpuName = '';
  if (navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        gpu = true;
        const info = (adapter as GPUAdapter & { info?: GPUAdapterInfo }).info;
        gpuName = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' · ');
      }
    } catch {
      gpu = false;
    }
  }
  const ua = navigator.userAgent;
  return {
    gpu,
    gpuName: gpuName || (gpu ? 'GPU sin nombre' : ''),
    cores: navigator.hardwareConcurrency || 1,
    mobile: /Android|iPhone|iPad|Mobile/i.test(ua),
    platform: /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'otro',
  };
}

export function describeDevice(d: DeviceInfo): string {
  const engine = d.gpu ? `GPU (WebGPU) · ${d.gpuName}` : 'CPU (sin WebGPU)';
  return `${d.platform} · ${engine} · ${d.cores} núcleos`;
}
