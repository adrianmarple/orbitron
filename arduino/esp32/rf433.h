// 433 MHz ASK receiver decoder for EV1527 / PT2262 remotes (24-bit frames).
// Frame: 24 bits of (1T high, 3T low) = 0 or (3T high, 1T low) = 1, then a 1T high
// and a ~31T low sync gap. Decoded in a pin-change ISR; the LED output is DMA-driven,
// so the ISR can't disturb it.

#pragma once

#include <Arduino.h>

static int rf433Pin = -1;
static volatile int64_t rf433LastEdge = 0;
static volatile uint32_t rf433Durations[49];
static volatile int rf433Count = 0;
static volatile uint32_t rf433Candidate = 0;
static volatile int64_t rf433CandidateTime = 0;
static volatile uint32_t rf433Code = 0;
static volatile uint32_t rf433Published = 0;
static uint32_t rf433Taken = 0;

static bool IRAM_ATTR rf433Near(uint32_t d, uint32_t target) {
  return d > target / 2 && d < target * 3 / 2;
}

static void IRAM_ATTR rf433Isr() {
  int64_t now = esp_timer_get_time();
  uint32_t d = now - rf433LastEdge;
  rf433LastEdge = now;
  bool wasHigh = !digitalRead(rf433Pin);

  if (wasHigh || d < 4000) {
    if (rf433Count < 49) rf433Durations[rf433Count] = d;
    rf433Count++;
    return;
  }

  // A long low is a sync gap: the 49 durations before it are one frame.
  int count = rf433Count;
  rf433Count = 0;
  if (count != 49) return;
  uint32_t t = d / 31;
  if (t < 150 || t > 700 || !rf433Near(rf433Durations[48], t)) return;
  uint32_t code = 0;
  for (int i = 0; i < 48; i += 2) {
    uint32_t h = rf433Durations[i];
    uint32_t l = rf433Durations[i + 1];
    code <<= 1;
    if (rf433Near(h, 3 * t) && rf433Near(l, t)) code |= 1;
    else if (!(rf433Near(h, t) && rf433Near(l, 3 * t))) return;
  }

  // Remotes repeat each frame while a key is held; a lone match is likely noise.
  if (code == rf433Candidate && now - rf433CandidateTime < 300000) {
    rf433Code = code;
    rf433Published++;
  }
  rf433Candidate = code;
  rf433CandidateTime = now;
}

void rf433Begin(int pin) {
  rf433Pin = pin;
  pinMode(pin, INPUT);
  rf433LastEdge = esp_timer_get_time();
  attachInterrupt(pin, rf433Isr, CHANGE);
  Serial.println("433 MHz receiver on GPIO " + String(pin));
}

// True once per received frame (repeats included), so holding a key keeps returning codes.
bool rf433TakeCode(uint32_t* code) {
  uint32_t published = rf433Published;
  if (rf433Pin < 0 || published == rf433Taken) return false;
  *code = rf433Code;
  rf433Taken = published;
  return true;
}
