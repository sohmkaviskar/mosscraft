// Tiny helpers for GLSL source strings. Pure, so they can be tested without WebGL.

// Inserts "#define" lines right after the "#version" line (which must stay the first line of a
// GLSL ES 3.00 shader). With no defines the source is returned unchanged, which keeps the Off tier's
// programs identical to what they were before shaders existed.
export function withDefines(source, defines) {
  if (!defines || !defines.length) return source;
  const nl = source.indexOf('\n');
  if (nl < 0 || !source.startsWith('#version 300 es')) {
    throw new Error('GLSL source must start with "#version 300 es"');
  }
  return source.slice(0, nl) + '\n' + defines.map((d) => '#define ' + d).join('\n') + source.slice(nl);
}
