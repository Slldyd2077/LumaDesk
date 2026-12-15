# Input and video latency

[简体中文](latency.zh-CN.md) · [Run records](benchmarks/2026-12-15-mac.json) · [Two-computer test](comparison.md)

## What changed

A single pointer movement goes directly to the data channel. A burst keeps one pending position. Releasing a mouse button flushes any pending drag first. On Apple silicon, the detail preset prefers smooth VP8 at up to 1920 × 1080. Other codecs remain available. A dock or taskbar resize no longer breaks an approval when the captured display and coordinate mapping stay the same.

## Local experiment · December 15, 2026

Two packaged Electron clients on one Apple silicon Mac, macOS 26.2, 1920 × 1080 scrolling text, detail preset, one fresh connection per run. The second series used the same instrumented harness for both builds and kept every attempt. Order was A B B A B A A B B A A B. A was 0.1.1 and B was 0.1.2.

| Observed per run | 0.1.1 | 0.1.2 |
| --- | ---: | ---: |
| Connections with first picture | 2 of 6 | 6 of 6 |
| Negotiated codec in completed runs | H.265 | VP8 |
| Median pointer delivery | 5.5 ms | 0.6–0.9 ms |
| 95th percentile pointer delivery | 7.1–7.2 ms | 0.8–1.4 ms |
| Median wheel to decoded marker | 167.1–220.2 ms | 103.8–148.6 ms |
| Encoded frames per second | 25.7–26.5 | 28.7–29.1 |

Ranges show the minimum and maximum of the individual run statistics. Each completed run received all 120 pointer samples and all 20 visual responses. Four baseline attempts ended before the first picture. Each coincided with a work area change. Only two baseline runs produced timings, so avoid extrapolating a speedup from these figures.

The first series, before adding display event logging, delivered a first picture in 1 of 4 baseline runs and 4 of 4 candidate runs. The table covers only the second series.

## Reproduce

On a development checkout, build the native helper and run

```sh
npm run build:native
npm run test:latency
```

Set `LUMA_EXECUTABLE` to the full path of the **executable inside the installed app** to exercise a specific build. Keep the test script and OS fixed between versions. `LUMA_WIDTH` defaults to 1920, `LUMA_MODE` to detail, and `LUMA_CODEC` to auto. The harness creates fresh profiles, a synthetic scrolling document and a real WebRTC connection.

**Pointer delivery** measures generated DOM movement through the viewer and data channel to the host renderer. **Wheel to decoded marker** measures the wheel event, an artificial change in the source canvas, encoding, transport and receipt of the decoded frame. Neither includes hardware input, actual application processing, monitor scanout or a WAN. Use [the paired trial](comparison.md) to evaluate perceived responsiveness, readability and agent accuracy outside the lab.
