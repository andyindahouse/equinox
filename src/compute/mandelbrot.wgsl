// Mandelbrot por trozos con supersampling. Mantener en sincronía con shade.ts (versión CPU).

struct Params {
  origin: vec2<f32>,
  scale: f32,
  maxIter: u32,
  size: vec2<u32>,
  ss: u32,
  sampleStart: u32,
  sampleCount: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> accum: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> outPx: array<u32>;

fn palette(t: f32) -> vec3<f32> {
  return vec3<f32>(0.5) + vec3<f32>(0.5) * cos(6.2831853 * (vec3<f32>(t) + vec3<f32>(0.0, 0.10, 0.20)));
}

fn shade(c: vec2<f32>) -> vec3<f32> {
  var z = vec2<f32>(0.0);
  var i: u32 = 0u;
  loop {
    if (i >= P.maxIter) { return vec3<f32>(0.0); }
    z = vec2<f32>(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    if (dot(z, z) > 65536.0) { break; }
    i = i + 1u;
  }
  let mu = f32(i) + 1.0 - log2(0.5 * log2(dot(z, z)));
  return palette(sqrt(max(mu, 0.0)) * 0.12 + 0.55);
}

@compute @workgroup_size(8, 8)
fn accumulate(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.size.x || gid.y >= P.size.y) { return; }
  let idx = gid.y * P.size.x + gid.x;
  let inv = 1.0 / f32(P.ss);
  var sum = vec3<f32>(0.0);
  for (var s = P.sampleStart; s < P.sampleStart + P.sampleCount; s = s + 1u) {
    let sx = (f32(s % P.ss) + 0.5) * inv;
    let sy = (f32(s / P.ss) + 0.5) * inv;
    let c = P.origin + vec2<f32>(f32(gid.x) + sx, -(f32(gid.y) + sy)) * P.scale;
    sum = sum + shade(c);
  }
  if (P.sampleStart == 0u) {
    accum[idx] = vec4<f32>(sum, 0.0);
  } else {
    accum[idx] = accum[idx] + vec4<f32>(sum, 0.0);
  }
}

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= P.size.x || gid.y >= P.size.y) { return; }
  let idx = gid.y * P.size.x + gid.x;
  let col = clamp(accum[idx].rgb / f32(P.ss * P.ss), vec3<f32>(0.0), vec3<f32>(1.0));
  outPx[idx] = pack4x8unorm(vec4<f32>(col, 1.0));
}
