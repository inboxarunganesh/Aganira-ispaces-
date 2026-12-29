"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from "three-gpu-pathtracer";
import type { RenderStyle } from "./renderStyles";

export type PhotoProgress = { samples: number; total: number; phase: "preparing" | "rendering" | "done" };

/**
 * Photo-quality still: path traces the current view (light bouncing between surfaces, soft shadows,
 * reflections in polished floors and glass), like an offline renderer, a sample at a time. The live
 * view is untouched; this runs only while a photo is being made.
 */
export function PhotoRender({
  style,
  total,
  onProgress,
  onDone,
  finishRef,
}: {
  /** Light and exposure for the photo; the model itself is untouched. */
  style: RenderStyle;
  total: number;
  onProgress: (p: PhotoProgress) => void;
  onDone: () => void;
  /** Set to a function that draws the finished (denoised) photo onto the canvas, for "Finish now". */
  finishRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const { gl, scene, camera, invalidate } = useThree();
  const tracer = useRef<WebGLPathTracer | null>(null);
  const finished = useRef(false);
  const last = useRef(-1);

  useEffect(() => {
    onProgress({ samples: 0, total, phase: "preparing" });
    const prev = { env: scene.environment, bg: scene.background, envI: scene.environmentIntensity, exposure: gl.toneMappingExposure };
    // Sky light: what comes in through the windows, set by the style. At night the room lights do the rest.
    const sky = new GradientEquirectTexture(256);
    sky.topColor.set(style.sky[0]);
    sky.bottomColor.set(style.sky[1]);
    sky.exponent = 2;
    sky.update();
    scene.environment = sky;
    scene.environmentIntensity = style.skyStrength;
    scene.background = new THREE.Color(style.night ? "#15120e" : "#e8ecef");
    gl.toneMappingExposure = style.exposure;

    const pt = new WebGLPathTracer(gl);
    pt.bounces = 6;
    pt.transmissiveBounces = 6;
    pt.filterGlossyFactor = 0.35; // tames fireflies from small bright lights on glossy surfaces
    pt.tiles.set(2, 2);
    pt.renderDelay = 0;
    pt.minSamples = 1;
    pt.fadeDuration = 0;
    pt.rasterizeScene = false;
    // Testing aid: ?photoScale=0.5 renders fewer pixels (for machines without a graphics card).
    const scale = Number(new URLSearchParams(window.location.search).get("photoScale"));
    if (scale > 0.1 && scale <= 1) pt.renderScale = scale;
    pt.multipleImportanceSampling = true;
    tracer.current = pt;
    let cancelled = false;
    // Building the scene's acceleration structure takes a moment: let the "preparing" message paint first.
    const t = setTimeout(() => {
      if (cancelled) return;
      pt.setScene(scene, camera);
      onProgress({ samples: 0, total, phase: "rendering" });
      invalidate();
    }, 50);
    return () => {
      cancelled = true;
      clearTimeout(t);
      pt.dispose();
      tracer.current = null;
      sky.dispose();
      scene.environment = prev.env;
      scene.background = prev.bg;
      scene.environmentIntensity = prev.envI;
      gl.toneMappingExposure = prev.exposure;
      invalidate();
    };
    // Set up once per photo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Draws the accumulated image through an edge-preserving denoiser: smooths the remaining grain, keeps edges. */
  const finish = () => {
    const pt = tracer.current;
    if (!pt) return;
    const n = pt.samples;
    const mat = new DenoiseMaterial({ map: pt.target.texture, blending: THREE.NoBlending, premultipliedAlpha: gl.getContextAttributes()?.premultipliedAlpha ?? true }) as THREE.ShaderMaterial;
    // Fewer passes leave more grain: blur wider and accept bigger colour differences as noise.
    mat.uniforms.sigma.value = n < 48 ? 3.5 : n < 160 ? 2.5 : 1.8;
    mat.uniforms.threshold.value = n < 48 ? 0.45 : n < 160 ? 0.28 : 0.16;
    mat.uniforms.kSigma.value = 1;
    const quad = new FullScreenQuad(mat);
    gl.setRenderTarget(null);
    quad.render(gl);
    quad.dispose();
    mat.dispose();
    finished.current = true;
  };
  if (finishRef) finishRef.current = finish;

  useFrame(() => {
    const pt = tracer.current;
    if (!pt || finished.current) return;
    pt.renderSample();
    const n = Math.floor(pt.samples);
    if (n !== last.current) {
      last.current = n;
      onProgress({ samples: n, total, phase: n >= total ? "done" : "rendering" });
    }
    if (n >= total) {
      finish();
      onDone();
      return;
    }
    invalidate();
  }, 2);

  return null;
}
