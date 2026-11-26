import shaderCode from './mandelbrot.wgsl?raw';
import { tileOrigin, type Engine, type TileJob } from './types';

const MAX_TILE = 256;
// Presupuesto de iteraciones por píxel en cada envío a la GPU: evita que el sistema aborte por tardar demasiado.
const ITER_BUDGET_PER_PASS = 40_000;

export async function createGpuEngine(): Promise<Engine | null> {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  let lost = false;
  device.lost.then(() => (lost = true));

  const module = device.createShaderModule({ code: shaderCode });
  const info = await module.getCompilationInfo();
  if (info.messages.some((m) => m.type === 'error')) {
    console.error(info.messages);
    return null;
  }

  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const accumulate = device.createComputePipeline({ layout: pipelineLayout, compute: { module, entryPoint: 'accumulate' } });
  const resolve = device.createComputePipeline({ layout: pipelineLayout, compute: { module, entryPoint: 'resolve' } });

  const pixels = MAX_TILE * MAX_TILE;
  const uniforms = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const accum = device.createBuffer({ size: pixels * 16, usage: GPUBufferUsage.STORAGE });
  const out = device.createBuffer({ size: pixels * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readback = device.createBuffer({ size: pixels * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bindGroup = device.createBindGroup({
    layout,
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      { binding: 1, resource: { buffer: accum } },
      { binding: 2, resource: { buffer: out } },
    ],
  });

  const params = new ArrayBuffer(48);
  const f32 = new Float32Array(params);
  const u32 = new Uint32Array(params);
  let chain: Promise<unknown> = Promise.resolve();

  const dispatch = (pipeline: GPUComputePipeline, job: TileJob) => {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(job.w / 8), Math.ceil(job.h / 8));
    pass.end();
    return encoder;
  };

  const run = async (job: TileJob): Promise<Uint8ClampedArray<ArrayBuffer>> => {
    if (lost) throw new Error('GPU perdida');
    if (job.w > MAX_TILE || job.h > MAX_TILE) throw new Error(`Trozo mayor de ${MAX_TILE}px`);
    const [ox, oy] = tileOrigin(job);
    const { ss, maxIter } = job.quality;
    const total = ss * ss;
    const perPass = Math.max(1, Math.min(total, Math.floor(ITER_BUDGET_PER_PASS / maxIter)));

    f32[0] = ox;
    f32[1] = oy;
    f32[2] = job.view.scale;
    u32[3] = maxIter;
    u32[4] = job.w;
    u32[5] = job.h;
    u32[6] = ss;
    for (let start = 0; start < total; start += perPass) {
      u32[7] = start;
      u32[8] = Math.min(perPass, total - start);
      device.queue.writeBuffer(uniforms, 0, params);
      device.queue.submit([dispatch(accumulate, job).finish()]);
    }
    const encoder = dispatch(resolve, job);
    const bytes = job.w * job.h * 4;
    encoder.copyBufferToBuffer(out, 0, readback, 0, bytes);
    device.queue.submit([encoder.finish()]);

    await readback.mapAsync(GPUMapMode.READ, 0, bytes);
    const result = new Uint8ClampedArray(readback.getMappedRange(0, bytes).slice(0));
    readback.unmap();
    return result;
  };

  return {
    kind: 'gpu',
    label: `GPU · ${adapter.info?.vendor || 'WebGPU'} ${adapter.info?.architecture || ''}`.trim(),
    render(job) {
      const result = chain.then(() => run(job));
      chain = result.catch(() => undefined);
      return result;
    },
    dispose() {
      device.destroy();
    },
  };
}
