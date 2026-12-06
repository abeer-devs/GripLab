#include <Arduino.h>

constexpr uint8_t SENSOR_PINS[] = {A1, A2, A3, A4};
constexpr unsigned long SAMPLE_INTERVAL_MS = 50;
unsigned long lastSample = 0;

void setup() {
  Serial.begin(115200);
  Serial.println(F("time_ms,a1,a2,a3,a4"));
}

void loop() {
  const unsigned long now = millis();
  if (now - lastSample < SAMPLE_INTERVAL_MS) {
    return;
  }
  lastSample = now;

  Serial.print(now);
  for (const uint8_t pin : SENSOR_PINS) {
    // Let the ADC settle after switching channels.
    analogRead(pin);
    Serial.print(',');
    Serial.print(analogRead(pin));
  }
  Serial.println();
}
