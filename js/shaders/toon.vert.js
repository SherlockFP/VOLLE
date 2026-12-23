// Toon vertex shader — passes normal + worldPos to frag
export const toonVertexShader = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vTint;
#endif

void main() {
    vUv = uv;
    #ifdef USE_COLOR
        vTint = color;
    #endif
    vec3 transformed = position;
    vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    vNormal = normalize(normalMatrix * objectNormal);
    vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

// Outline vertex shader — inflate along normals
export const outlineVertexShader = `
#include <common>
#include <skinning_pars_vertex>
uniform float outlineThickness;
#ifdef USE_SKINNING
attribute vec3 batchHull;
#endif

void main() {
    #ifdef USE_SKINNING
        vec3 transformed = position + batchHull * outlineThickness;
    #else
        vec3 transformed = position + normal * outlineThickness;
    #endif
    #include <skinbase_vertex>
    #include <skinning_vertex>
    gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    #ifdef USE_SKINNING
        // Batched character: trace the body only, not its black hull, knife or cosmetics.
        if (uv.x < -1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #endif
}
`;
