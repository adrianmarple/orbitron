#pragma once
#include <math.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

// Defined in esp32.ino. applyPrefs takes it to keep pattern-state mutations
// (setupPatternScratch's memset + pointer reassigns) out of the render loop.
extern SemaphoreHandle_t render_mutex;

// Pattern IDs
#define PATTERN_DEFAULT     0
#define PATTERN_STATIC      1
#define PATTERN_SIN         2
#define PATTERN_PULSES      3
#define PATTERN_FIREFLIES   4
#define PATTERN_LIGHTFIELD  5
#define PATTERN_LIGHTNING   6
#define PATTERN_LINESINE    7

// Color mode IDs (idleColor)
#define COLOR_GRADIENT 0
#define COLOR_FIXED    1
#define COLOR_RAINBOW  2
#define COLOR_TRICOLOR 3

// Prefs struct (shared between template and esp32)
struct Prefs {
  int idlePattern;          // PATTERN_*, default 0
  int idleColor;            // COLOR_*, default 0
  // One palette shared by every color mode: fixed uses color1; gradient uses
  // color1 (brighter) and color2 (dimmer); tricolor uses all three.
  long color1;              // packed 0xRRGGBB, default #25ff59
  long color2;              // packed 0xRRGGBB, default #00607c
  long color3;              // packed 0xRRGGBB, default #ff00aa
  // gradient uses gradientThreshold alone; tricolor uses both as its two band edges.
  int gradientThreshold;    // 0-100, default 66
  int gradientThreshold2;   // 0-100, default 100
  float rainbowDuration;    // seconds per full hue cycle, default 10.0
  float rainbowFade;        // 0-100 hue spread across the pattern, default 0
  float idleDensity;        // default 70.0
  float idleBlend;          // 0-100, default 60.0
  float idleFrameRate;      // fps, default 25.0
  int brightness;           // 0-100, default 100
  float staticDirX, staticDirY, staticDirZ;  // default (0.707, 0.707, 0)
  int staticRotation;       // bool, default 0
  float staticRotationTime; // seconds, default 8.0
  float sinDirX, sinDirY, sinDirZ;  // default (1, 0, 0)
  int sinMin;               // 0-255, default 25
  int rippleWidth;          // 0-100, default 9
  float patternBiasX, patternBiasY, patternBiasZ;  // default (0, 1, 0)
  float sinWaveCycles;      // default 4.0
  int sinRadial;            // bool, default 0
  int sinRadialReverse;     // bool, default 0
};

// Pattern state — fixed-size, not geometry-dependent
#define MAX_HEADS 64
int head_count = 1;
int fluid_heads[MAX_HEADS];
int fluid_head_buffer[MAX_HEADS];

#define MAX_PULSES 8
struct PulseState { float x, y, z; unsigned long start_ms, duration_ms; bool active; };
PulseState pulses[MAX_PULSES];
float pulses_base_duration_s = 5.0f;  // tracks 70/idleFrameRate; rescales in-flight pulses on change

unsigned long lf_last_ms = 0;
float wave_phase = 0.0f;
unsigned long wave_last_ms = 0;
float lightning_time_pressure = 0.0f;
float rainbow_phase = 0.0f;
unsigned long rainbow_last_ms = 0;

// Prefs-derived globals (set by applyPrefs)
int idlePattern = PATTERN_DEFAULT;
int idleColor = COLOR_GRADIENT;
int c1_r = 0x25, c1_g = 0xff, c1_b = 0x59;
int c2_r = 0x00, c2_g = 0x60, c2_b = 0x7c;
int c3_r = 0xff, c3_g = 0x00, c3_b = 0xaa;
int delta_r = 0x25, delta_g = 0x9f, delta_b = -0x23;  // color1 - color2
float inv_threshold = 100.0f / 66.0f;
float rainbow_duration = 10.0f;
float rainbow_spread = 0.0f;  // rainbowFade/150, hue spread across target values
float tri_thresh1 = 0.66f;         // gradientThreshold/100
float tri_inv_thresh1 = 1.0f/0.66f; // 1/tri_thresh1
float tri_inv_span = 1.0f/0.34f;    // 100/(gradientThreshold2 - gradientThreshold)
float idleDensity = 70.0f;
float idleBlend = 60.0f;
float idleFrameRate = 25.0f;
int brightness = 100;
float staticDirX = 0.707f, staticDirY = 0.707f, staticDirZ = 0.0f;
int staticRotation = 0;
float staticRotationTime = 8.0f;
float sinDirX = 1.0f, sinDirY = 0.0f, sinDirZ = 0.0f;
int sinMin = 25;
int rippleWidth = 9;
float patternBiasX = 0.0f, patternBiasY = 1.0f, patternBiasZ = 0.0f;
float sinWaveCycles = 4.0f;
int sinRadial = 0;
int sinRadialReverse = 0;
float alpha = 0.3f;
float brightness_factor = 1.0f;

void computeLinesinePositions() {
  if (!linesine_positions || SIZE == 0) return;
  int* dist = (int*)malloc(SIZE * sizeof(int));
  int* queue = (int*)malloc(SIZE * sizeof(int));
  for (int i = 0; i < SIZE; i++) dist[i] = -1;
  int head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  int maxDist = 0;
  while (head < tail) {
    int node = queue[head++];
    for (int j = 0; j < MAX_NEIGHBORS; j++) {
      int n = neighbors[node][j];
      if (n == 0xffff) break;
      if (dist[n] < 0) {
        dist[n] = dist[node] + 1;
        if (dist[n] > maxDist) maxDist = dist[n];
        queue[tail++] = n;
      }
    }
  }
  for (int i = 0; i < SIZE; i++)
    linesine_positions[i] = (maxDist > 0 && dist[i] >= 0) ? (float)dist[i] / maxDist : 0.0f;
  free(dist);
  free(queue);
}

void setupPatternScratch(int pattern) {
  fluid_values = nullptr;
  lightning_fluid = nullptr;
  lightning_to_sink = nullptr;
  lightning_distance = nullptr;
  lightning_bfs_queue = nullptr;
  pattern_target = nullptr;
  linesine_positions = nullptr;
  if (!scratch) return;
  memset(scratch, 0, scratch_size);
  switch (pattern) {
    case PATTERN_DEFAULT:
    case PATTERN_FIREFLIES:
      fluid_values = (float*)scratch;
      break;
    case PATTERN_LIGHTNING:
      lightning_fluid     = (float*)scratch;
      lightning_to_sink   = (int16_t*)(scratch + (size_t)RAW_SIZE * sizeof(float));
      lightning_distance  = lightning_to_sink + SIZE;
      lightning_bfs_queue = lightning_distance + SIZE;
      break;
    case PATTERN_PULSES:
    case PATTERN_LIGHTFIELD:
      pattern_target = (float*)scratch;
      break;
    case PATTERN_LINESINE:
      linesine_positions = (float*)scratch;
      computeLinesinePositions();
      break;
    default:
      break;
  }
}

// Caller is responsible for holding render_mutex (or for being on a code path
// where the render task isn't running, e.g. setup() before tasks start).
// Typically called via savePrefsAndApply() which acquires the mutex once for
// both savePrefs and applyPrefs — that single lock also covers the flash
// write inside savePrefs, ensuring it happens between frames (no DMA active)
// so the WS2812 encoder ISR can't underrun.
void applyPrefs(Prefs& p) {
  idleColor = p.idleColor;
  c1_r = (p.color1 >> 16) & 0xff; c1_g = (p.color1 >> 8) & 0xff; c1_b = p.color1 & 0xff;
  c2_r = (p.color2 >> 16) & 0xff; c2_g = (p.color2 >> 8) & 0xff; c2_b = p.color2 & 0xff;
  c3_r = (p.color3 >> 16) & 0xff; c3_g = (p.color3 >> 8) & 0xff; c3_b = p.color3 & 0xff;
  delta_r = c1_r - c2_r;
  delta_g = c1_g - c2_g;
  delta_b = c1_b - c2_b;
  inv_threshold = 100.0f / (p.gradientThreshold != 0 ? p.gradientThreshold : 1);
  rainbow_duration = p.rainbowDuration > 0.01f ? p.rainbowDuration : 0.01f;
  rainbow_spread = p.rainbowFade / 150.0f;
  tri_thresh1 = p.gradientThreshold / 100.0f;
  if (tri_thresh1 < 0.01f) tri_thresh1 = 0.01f;
  tri_inv_thresh1 = 1.0f / tri_thresh1;
  // Keep the span away from zero (and keep its sign) so a gradientThreshold2 at or
  // below gradientThreshold degrades to a hard edge instead of dividing by zero.
  float tri_span = (p.gradientThreshold2 - p.gradientThreshold) / 100.0f;
  if (tri_span < 0.01f && tri_span > -0.01f) tri_span = tri_span < 0.0f ? -0.01f : 0.01f;
  tri_inv_span = 1.0f / tri_span;
  idleDensity = p.idleDensity;
  idleBlend = p.idleBlend;
  idleFrameRate = p.idleFrameRate;
  brightness = p.brightness;
  int prev_idlePattern = idlePattern;
  idlePattern = p.idlePattern;
  if (idlePattern != prev_idlePattern) setupPatternScratch(idlePattern);
  staticDirX = p.staticDirX; staticDirY = p.staticDirY; staticDirZ = p.staticDirZ;
  staticRotation = p.staticRotation;
  staticRotationTime = p.staticRotationTime;
  sinDirX = p.sinDirX; sinDirY = p.sinDirY; sinDirZ = p.sinDirZ;
  sinMin = p.sinMin;
  rippleWidth = p.rippleWidth;
  patternBiasX = p.patternBiasX; patternBiasY = p.patternBiasY; patternBiasZ = p.patternBiasZ;
  sinWaveCycles = p.sinWaveCycles;
  sinRadial = p.sinRadial;
  sinRadialReverse = p.sinRadialReverse;
  float frame_delta = (1.0f / p.idleFrameRate) * expf(2.7f - p.idleBlend / 17.0f);
  alpha = 1.0f - expf(-10.0f * frame_delta);
  brightness_factor = (p.brightness / 100.0f) * (p.brightness / 100.0f);
}

// One channel of the rainbow triangle wave: a third of the cycle ramping up,
// a third ramping down, a third dark. Returns 0-255.
inline float rainbowChannel(float x) {
  x -= floorf(x);
  float v = 1.0f - fabsf(x * 3.0f - 1.0f);
  return v > 0.0f ? v * 255.0f : 0.0f;
}

// Advances the time-varying parts of the color state. Called once per frame
// before the pattern runs.
void advanceColorFrame() {
  unsigned long now_ms = millis();
  if (rainbow_last_ms == 0) rainbow_last_ms = now_ms;
  float dt = (now_ms - rainbow_last_ms) / 1000.0f;
  rainbow_last_ms = now_ms;
  if (idleColor == COLOR_RAINBOW)
    rainbow_phase = fmodf(rainbow_phase + dt / rainbow_duration, 1.0f);
}

// Writes one pixel's RGB according to the active color mode.
// target_v is the pattern's pre-blend target value, which drives the color ramp
// (Python's target_values); scale is that pixel's brightness multiplier, i.e.
// the post-blend render value times brightness_factor.
inline void colorPixel(float* px, float target_v, float scale) {
  switch (idleColor) {
    case COLOR_FIXED:
      px[0] = c1_r * scale;
      px[1] = c1_g * scale;
      px[2] = c1_b * scale;
      break;
    case COLOR_RAINBOW: {
      // rainbow_spread 0 gives every pixel the same hue, so the whole piece
      // cycles through the rainbow as one solid color.
      float hue = sqrtf(target_v > 0.0f ? target_v : 0.0f) * rainbow_spread + rainbow_phase;
      px[0] = rainbowChannel(hue + 0.33333f) * scale;
      px[1] = rainbowChannel(hue) * scale;
      px[2] = rainbowChannel(hue + 0.66666f) * scale;
      break;
    }
    case COLOR_TRICOLOR: {
      float start_v = target_v * tri_inv_span - tri_thresh1;
      if (start_v > 1.0f) start_v = 1.0f;
      float end_v = 1.0f - target_v * tri_inv_thresh1;
      if (end_v > 1.0f) end_v = 1.0f;
      if (end_v < 0.0f) end_v = 0.0f;
      float mid_v = 1.0f - start_v - end_v;
      if (mid_v < 0.0f) mid_v = 0.0f;
      px[0] = (c1_r * start_v + c2_r * mid_v + c3_r * end_v) * scale;
      px[1] = (c1_g * start_v + c2_g * mid_v + c3_g * end_v) * scale;
      px[2] = (c1_b * start_v + c2_b * mid_v + c3_b * end_v) * scale;
      break;
    }
    default: {
      float tv = target_v * inv_threshold;
      if (tv > 1.0f) tv = 1.0f;
      px[0] = (c2_r + delta_r * tv) * scale;
      px[1] = (c2_g + delta_g * tv) * scale;
      px[2] = (c2_b + delta_b * tv) * scale;
      break;
    }
  }
}

// Matches Python's render_pulse shape formula. Returns brightness in [0, ~1].
// dot: pixel's dot product with the pulse direction. t: wavefront position [0,1].
inline float pulseSample(float dot, float t, float width) {
  float ds = (dot/4.0f + 0.75f)/width + (-0.5f*(t + 1.0f)/width + 1.0f - t);
  float v = ds*(1.0f - ds)/3.0f;
  return (v > 0.0f) ? v*v*12.0f : 0.0f;
}

void applyTargetValues(float brightness_scale) {
  float one_minus_alpha = 1.0f - alpha;
  float bf = brightness_factor * brightness_scale;
  for (int i = 0; i < RAW_SIZE; i++) {
    int u = raw_to_unique[i];
    float target_v = pattern_target[u];
    float v2 = render_values[i] * one_minus_alpha + target_v * alpha;
    render_values[i] = v2;
    colorPixel(pixels[i], target_v, v2 * bf);
  }
}

void applyFluidValues(float* fv, float brightness_scale) {
  float bf = brightness_factor * brightness_scale;
  for (int i = 0; i < RAW_SIZE; i++) {
    float v = fv[i]; render_values[i] = v;
    colorPixel(pixels[i], v, v * bf);
  }
}

void runDefault() {
  float target_head_count = SIZE * idleDensity / 1600.0f;
  float head_ratio = head_count / target_head_count;
  float dampening_factor = 1.0f + head_ratio * head_ratio * 5.0f;
  float density_scale = dampening_factor / (idleDensity * 0.03f);
  int new_head_count = 0;
  for (int i = 0; i < head_count; i++) {
    int head = fluid_heads[i];
    for (int j = 0; j < MAX_NEIGHBORS; j++) {
      if (new_head_count >= MAX_HEADS) break;
      int n = neighbors[head][j]; if (n == 0xffff) break;
      float x = (fluid_values[dupes_to_uniques[n][0]] + 0.01f) * density_scale;
      if (x * 0x10000 < random(0xffff)) fluid_head_buffer[new_head_count++] = n;
    }
  }
  float scc = 0.01f / (head_ratio * head_ratio);
  if (new_head_count < MAX_HEADS && scc * 0x10000 > random(0xffff))
    fluid_head_buffer[new_head_count++] = random(SIZE);
  if (new_head_count != 0) { memcpy(fluid_heads, fluid_head_buffer, sizeof(fluid_heads)); head_count = new_head_count; }
  for (int i = 0; i < head_count; i++) {
    fluid_values[dupes_to_uniques[fluid_heads[i]][0]] = 1.0f;
    fluid_values[dupes_to_uniques[fluid_heads[i]][1]] = 1.0f;
  }
  float one_minus_alpha = 1.0f - alpha;
  for (int i = 0; i < RAW_SIZE; i++) {
    fluid_values[i] *= 0.86f;
    float target_v = fluid_values[i] * fluid_values[i];
    float v2 = render_values[i] * one_minus_alpha + target_v * alpha;
    render_values[i] = v2;
    colorPixel(pixels[i], target_v, v2 * brightness_factor);
  }
}

void runFireflies() {
  int target_head_count = (int)(SIZE * idleDensity / 2000); if (target_head_count < 1) target_head_count = 1;
  int new_head_count = 0;
  for (int i = 0; i < head_count && new_head_count < MAX_HEADS; i++) {
    int head = fluid_heads[i];
    int nbrs[MAX_NEIGHBORS]; int nbr_count = 0;
    for (int j = 0; j < MAX_NEIGHBORS; j++) { int n = neighbors[head][j]; if (n == 0xffff) break; nbrs[nbr_count++] = n; }
    for (int j = nbr_count - 1; j > 0; j--) { int k = random(j+1); int tmp = nbrs[j]; nbrs[j] = nbrs[k]; nbrs[k] = tmp; }
    for (int j = 0; j < nbr_count; j++) {
      int n = nbrs[j];
      float dx = coords[head][0]-coords[n][0], dy = coords[head][1]-coords[n][1], dz = coords[head][2]-coords[n][2];
      float mag = sqrtf(dx*dx+dy*dy+dz*dz); if (mag > 0.001f) { dx/=mag; dy/=mag; dz/=mag; }
      float bias = (dx*patternBiasX + dy*patternBiasY + dz*patternBiasZ) * 2.0f + 1.0f;
      float x = (fluid_values[dupes_to_uniques[n][0]] + 0.02f) * 1.5f * bias;
      if (x < (float)random(0x10000) / 0x10000) {
        fluid_head_buffer[new_head_count++] = n;
        fluid_values[dupes_to_uniques[n][0]] = 1.0f; fluid_values[dupes_to_uniques[n][1]] = 1.0f;
        break;
      }
    }
  }
  while (new_head_count < target_head_count && new_head_count < MAX_HEADS) {
    int n = random(SIZE); fluid_head_buffer[new_head_count++] = n;
    fluid_values[dupes_to_uniques[n][0]] = 1.0f; fluid_values[dupes_to_uniques[n][1]] = 1.0f;
  }
  memcpy(fluid_heads, fluid_head_buffer, sizeof(fluid_heads)); head_count = new_head_count;
  float one_minus_alpha = 1.0f - alpha;
  for (int i = 0; i < RAW_SIZE; i++) {
    fluid_values[i] *= 0.84f;
    float target_v = fluid_values[i] * fluid_values[i];
    float v2 = render_values[i] * one_minus_alpha + target_v * alpha; render_values[i] = v2;
    colorPixel(pixels[i], target_v, v2 * brightness_factor);
  }
}

void runStatic() {
  float dx, dy, dz;
  if (staticRotation) { float theta = (millis()/1000.0f)*2.0f*PI/staticRotationTime; dx=sinf(theta); dy=cosf(theta); dz=0.0f; }
  else { dx=staticDirX; dy=staticDirY; dz=staticDirZ; }
  if (motionAvailable) motionTiltToUp(dx, dy, dz);
  float ab = brightness_factor * 0.2f;
  for (int i = 0; i < RAW_SIZE; i++) {
    int u = raw_to_unique[i];
    float target_v = (1.0f + dx*coords[u][0] + dy*coords[u][1] + dz*coords[u][2]) / 2.0f;
    if (target_v < 0.0f) target_v = 0.0f; if (target_v > 1.0f) target_v = 1.0f;
    colorPixel(pixels[i], target_v, ab);
  }
}

void runSin() {
  unsigned long now_ms = millis();
  if (wave_last_ms == 0) wave_last_ms = now_ms;
  float dt = (now_ms - wave_last_ms) / 1000.0f;
  wave_last_ms = now_ms;
  float period = idleDensity*idleDensity/150.0f;
  float speed = idleFrameRate*period/200.0f;
  wave_phase = fmodf(wave_phase + speed * dt * 2.0f * PI, 2.0f * PI);
  float phase = wave_phase;
  float min_val = sinMin/255.0f, denom = 2.0f+min_val;
  for (int i = 0; i < RAW_SIZE; i++) {
    int u = raw_to_unique[i];
    float dot = sinDirX*coords[u][0]+sinDirY*coords[u][1]+sinDirZ*coords[u][2];
    if (sinRadial) {
      dot = sqrtf(coords[u][0]*coords[u][0]+coords[u][1]*coords[u][1]+coords[u][2]*coords[u][2]);
      if (sinRadialReverse) dot = -dot;
    }
    float target_v = (sinf(-dot*period+phase)+1.0f+min_val)/denom;
    if (target_v<0.0f) target_v=0.0f; if (target_v>1.0f) target_v=1.0f;
    colorPixel(pixels[i], target_v, target_v*brightness_factor);
  }
}

void runPulses() {
  unsigned long now_ms = millis();
  float width = rippleWidth/100.0f;

  // If idleFrameRate changed, rescale in-flight pulses so their visual progress is preserved.
  // ratio < 1 = pulses get faster; ratio > 1 = slower.
  float new_base = 70.0f / idleFrameRate;
  if (new_base != pulses_base_duration_s && pulses_base_duration_s > 0.0f) {
    float ratio = new_base / pulses_base_duration_s;
    for (int p = 0; p < MAX_PULSES; p++) {
      if (!pulses[p].active) continue;
      pulses[p].start_ms    = (unsigned long)((float)pulses[p].start_ms * ratio + (float)now_ms * (1.0f - ratio));
      pulses[p].duration_ms = (unsigned long)((float)pulses[p].duration_ms * ratio);
    }
    pulses_base_duration_s = new_base;
  }

  for (int i = 0; i < SIZE; i++) pattern_target[i] = 0.0f;
  bool pulse_is_visible = false;
  for (int p = 0; p < MAX_PULSES; p++) {
    if (!pulses[p].active) continue;
    unsigned long elapsed_ms = now_ms - pulses[p].start_ms;
    if (elapsed_ms >= pulses[p].duration_ms) { pulses[p].active = false; continue; }
    float t = (float)elapsed_ms/(float)pulses[p].duration_ms;
    if (t < 0.5f) pulse_is_visible = true;
    t = 1.0f - t;
    for (int i = 0; i < SIZE; i++) {
      float dot = pulses[p].x*coords[i][0]+pulses[p].y*coords[i][1]+pulses[p].z*coords[i][2];
      float vv = pulseSample(dot, t, width);
      pattern_target[i] += vv; if (pattern_target[i]>1.0f) pattern_target[i]=1.0f;
    }
  }
  int active_count = 0;
  for (int p = 0; p < MAX_PULSES; p++) if (pulses[p].active) active_count++;
  float max_pulses = idleDensity/10.0f; if (max_pulses<2.0f) max_pulses=2.0f;
  if (active_count < (int)max_pulses) {
    // Spawn rate uses the engine framerate (30), not idleFrameRate, to match Pi.
    float spawn_chance = idleDensity/50.0f/30.0f;
    if (spawn_chance*0x10000 > random(0xffff) || !pulse_is_visible) {
      for (int p = 0; p < MAX_PULSES; p++) {
        if (!pulses[p].active) {
          // Origin: random point in geometry bounding box (NOT normalized), matches Pi.
          pulses[p].x = bbox_min[0] + ((float)random(0x10001)/0x10000)*(bbox_max[0]-bbox_min[0]);
          pulses[p].y = bbox_min[1] + ((float)random(0x10001)/0x10000)*(bbox_max[1]-bbox_min[1]);
          pulses[p].z = bbox_min[2] + ((float)random(0x10001)/0x10000)*(bbox_max[2]-bbox_min[2]);
          pulses[p].start_ms=now_ms;
          float dur_s = pulses_base_duration_s*(1.0f+random(0x10000)/(float)0x10000);
          pulses[p].duration_ms=(unsigned long)(dur_s*1000.0f);
          pulses[p].active=true; break;
        }
      }
    }
  }
  applyTargetValues(1.0f);
}

// murmur3 finalizer: decorrelates a sequential input into well-mixed bits.
inline uint32_t fmix32(uint32_t h) {
  h ^= h >> 16;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  h *= 0xc2b2ae35u;
  h ^= h >> 16;
  return h;
}

// Each pixel advances its own phase in pattern_target, wrapped to [0, 2π) every frame.
// A single ever-growing float clock multiplied by each pixel's speed loses precision
// with uptime: the per-frame step rounds coarser, so speed jumps at each power of two
// and, after ~19 days at 15fps, rounds to zero and freezes the pattern.
//
// Per-pixel speed/brightness/phase must be well mixed. Bare multiplicative hashes
// ((i+1)*K) are linear in i mod 2^32, so speeds and phases form a lattice that
// periodically falls into step: after a few hours of uptime the whole piece would
// swing between nearly dark and ~80% in episodes roughly every 40 minutes.
void runLightField() {
  if (!pattern_target) return;
  unsigned long now_ms = millis();
  float dt = (now_ms-lf_last_ms)/1000.0f; lf_last_ms = now_ms;
  float step = dt*2.0f*PI*(idleFrameRate/300.0f);
  for (int i = 0; i < RAW_SIZE; i++) {
    uint32_t seq = (uint32_t)(i+1)*0x9E3779B9u;
    uint32_t hf=fmix32(seq+1), hb=fmix32(seq+2), hp=fmix32(seq+3);
    float factor=(hf>>16)*(10.0f/65536.0f)+0.5f, rb=(hb>>16)*(0.9f/65536.0f)+0.1f, phase=(hp>>16)*(2.0f*PI/65536.0f);
    pattern_target[i] = fmodf(pattern_target[i] + step*factor, 2.0f*PI);
    float v=fmaxf(sinf(pattern_target[i]+phase),0.0f)*(rb*rb);
    render_values[i]=v;
    colorPixel(pixels[i], v, v*brightness_factor);
  }
}

void runLightning() {
  float decay=expf(-idleFrameRate/60.0f);
  for (int i = 0; i < RAW_SIZE; i++) lightning_fluid[i]*=decay;
  lightning_time_pressure+=((float)random(0x10000)/0x10000)*idleFrameRate/200.0f;
  if (lightning_time_pressure >= 1.0f) {
    lightning_time_pressure=0.0f;
    int sink=random(SIZE);
    lightning_fluid[dupes_to_uniques[sink][0]]=1.0f; lightning_fluid[dupes_to_uniques[sink][1]]=1.0f;
    for (int i=0;i<SIZE;i++) { lightning_to_sink[i]=-1; lightning_distance[i]=-1; }
    lightning_to_sink[sink]=sink; lightning_distance[sink]=0;
    int q_head=0,q_tail=0; lightning_bfs_queue[q_tail++]=sink;
    while (q_head<q_tail) {
      int node=lightning_bfs_queue[q_head++];
      for (int j=0;j<MAX_NEIGHBORS;j++) {
        int n=neighbors[node][j]; if (n==0xffff) break;
        if (lightning_distance[n]<0) { lightning_distance[n]=lightning_distance[node]+1; lightning_to_sink[n]=node; lightning_bfs_queue[q_tail++]=n; }
      }
    }
    int source_count=(int)(SIZE*idleDensity/1000);
    for (int s=0;s<source_count;s++) {
      int source=random(SIZE);
      while (source!=sink) {
        int parent=lightning_to_sink[source]; if (parent<0) break;
        float value=0.5f+expf(-(float)lightning_distance[source]/SIZE*100.0f);
        lightning_fluid[dupes_to_uniques[source][0]]=value; lightning_fluid[dupes_to_uniques[source][1]]=value;
        source=parent;
      }
    }
  }
  applyFluidValues(lightning_fluid,1.0f);
}

void runLineSine() {
  if (!linesine_positions) return;
  unsigned long now_ms = millis();
  if (wave_last_ms == 0) wave_last_ms = now_ms;
  float dt = (now_ms - wave_last_ms) / 1000.0f;
  wave_last_ms = now_ms;
  float speed = idleFrameRate * sinWaveCycles / 200.0f;
  wave_phase = fmodf(wave_phase + speed * dt * 2.0f * PI, 2.0f * PI);
  float phase = wave_phase;
  for (int i = 0; i < RAW_SIZE; i++) {
    int u = raw_to_unique[i];
    float pos = linesine_positions[u];
    float wave_v = sinf(-pos * sinWaveCycles * 2.0f * PI + phase);
    if (wave_v < 0.0f) wave_v = 0.0f;
    colorPixel(pixels[i], wave_v, wave_v * brightness_factor);
  }
}
