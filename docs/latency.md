# Input and video latency

[简体中文](latency.zh-CN.md) · [Run records](benchmarks/2026-12-15-mac.json) · [Two-computer test](comparison.md)

## 0.8 preview · Generated scrolling comparison

[All 40 trials](benchmarks/2026-12-16-motion.json) · [Comparison runner](../test/compare-motion.cjs) · [Windows installation check](https://github.com/Slldyd2077/LumaDesk/actions/runs/49638384445)

Two isolated Electron clients ran over WebRTC loopback on one Apple silicon Mac. A used 0.7.1 `f906a3e` and B used 0.8.0 `3e7d52a`. Each configuration ran ABBA and then BAAB with 120 pointer events and 20 wheel markers per run. Each cell gives the median of four per-run values, except minimum width, which reports the lowest observed value. Feedback in milliseconds spans a generated wheel event to the first presented frame carrying the matching marker. One logical core is 100% host CPU. The 30/8 rows use a 30 fps and 8 Mbps cap.

| Source | Build | Presented fps | Min width px | P50 | P95 | P99 | Host CPU % |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1080p | 0.7.1 | 51.2 | 1920 | 43.4 | 93.7 | 162.8 | 94.1 |
| 1080p | 0.8.0 | 48.8 | 1920 | 48.5 | 115.8 | 163.0 | 101.0 |
| 1440p | 0.7.1 | 51.3 | 2560 | 64.4 | 128.1 | 136.9 | 128.8 |
| 1440p | 0.8.0 | 56.7 | 2560 | 46.6 | 69.9 | 72.0 | 179.3 |
| 1600p | 0.7.1 | 47.7 | 1920 | 54.0 | 107.6 | 160.6 | 135.5 |
| 1600p | 0.8.0 | 57.0 | 2560 | 53.6 | 72.2 | 77.7 | 201.7 |
| 2160p | 0.7.1 | 18.6 | 1920 | 63.7 | 851.0 | 1127.6 | 40.8 |
| 2160p | 0.8.0 | 47.6 | 3840 | 69.6 | 104.2 | 108.0 | 280.1 |
| 1600p · 30/8 | 0.7.1 | 27.1 | 2560 | 66.5 | 132.7 | 156.4 | 79.0 |
| 1600p · 30/8 | 0.8.0 | 28.2 | 2560 | 79.2 | 131.1 | 144.6 | 104.9 |

The candidate preserved source width at 1440p, 1600p and 4K, with higher CPU use. At 1080p, median frame rate declined and P95 increased. The capped 30/8 runs fell short of a steady 30 fps. In separate Windows runner tests, 1080p and 1600p sources presented at 38.5 and 39.7 fps after scaling to 1280×720 and 1280×800. These scores cannot establish native-resolution performance.

A preflight timed out with an unbuilt input helper. Both exports were compiled before measurements began. Other workloads were active and scheduling paused once under storage pressure. All 40 measured trials are retained. Generated video and dry-run input leave physical capture, IMEs, monitor scanout, real Skydive and a matched UU comparison unverified.

## Changes in 0.1.2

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

## 0.3.0 review · 1440p follow-up

[Individual trials](benchmarks/2026-12-15-1440p.json) · [Field observations and corrections](field-note.md)

Two isolated clients on one Apple silicon Mac, scrolling a synthetic document. Each run included 120 pointer samples and 20 wheel markers. The first four ran old, new, new, old. The old build used VP9 to reflect the reported codec. The candidate negotiated automatically. Codec, version and adaptation policy changed together. The last four runs covered two additional profiles.

| Build and settings | Encoded fps | Wheel to decoded marker P50 | P95 | Output |
| --- | ---: | ---: | ---: | --- |
| 0.2.0, forced VP9 | 19.7–29.8 | 165.7–176.0 ms | 196.0–209.4 ms | 2560 × 1440 |
| 0.3.0, detail, VP8 | 36.9–40.6 | 192.8–200.6 ms | 210.6–243.7 ms | 2560 × 1440 |
| 0.3.0, motion, VP8 | 35.9–36.8 | 82.8–90.2 ms | 91.8–117.9 ms | Reached 1707 × 960 |
| 0.3.0, 8 Mbps ceiling, 30 fps target | 28.9–29.0 | 215.7–237.8 ms | 247.5–265.6 ms | 2560 × 1600 |

Detail raised the frame cap during scrolling. More frames were encoded but the marker was slower to arrive. Motion was faster at the expense of text detail. Both motion trials recorded send queue pressure and a scale divisor of 1.5. One began to recover toward the end. This does not establish what caused the field incident. The 8 Mbps trials used about 4.8–4.9 Mbps of actual media traffic.

The experiment excludes physical desktop capture, real application processing and monitor scanout. It used a Mac 0.2.0 baseline instead of the original Windows 0.1.2 host. There was no concurrent UU session and no matched UU result. The experiment cannot identify the cause of the reported multi-second lag or demonstrate superiority.

## 0.3.1 interactive desktop candidate

The host requests up to 60 fps for the foreground display. Previews target 2 fps with a 480-pixel long edge. Detail starts at native resolution. During pointer or keyboard use, sustained encoding or network pressure favors reducing picture size. Motion starts at a maximum long edge of 1920 pixels. Custom frame and bitrate limits still apply. A static desktop may produce very few frames.

For direct LAN invitations the host requests early presentation through the [WebRTC playout delay extension](https://webrtc.googlesource.com/src/+/refs/heads/main/modules/rtp_rtcp/source/rtp_sender_video.cc) using an experimental setting in Electron 45. The 0–50 ms request excludes input, capture, codec and display costs. [Low-latency scheduling](https://webrtc.googlesource.com/src/+/refs/heads/main/modules/video_coding/timing/timing.cc) can increase judder over uneven Wi-Fi. Choose **Network → Use standard buffering when sharing** on the host before creating a new invitation. Public or custom signaling and configurations with TURN omit the fast playout extension. Retest this feature on every Electron upgrade.

Use `LUMA_HOST_EXECUTABLE` and `LUMA_VIEWER_EXECUTABLE` for mixed builds and `LUMA_BUFFERED=1` for a standard-buffer control. The harness reads a black/white marker in a generated document only. Presented fps counts video frames submitted to the compositor. Wheel-to-video time runs from a synthetic wheel event to the first video callback showing a changed marker. It excludes physical scanout and cannot be compared directly to another product's frame-delay counter.

## 0.3.2 candidate · Wheel to presented marker

[All trials](benchmarks/2026-12-15-foreground.json) · [Windows runner](https://github.com/Slldyd2077/LumaDesk/actions/runs/49539008342)

Two packaged clients on one Apple silicon Mac used separate profiles and a real WebRTC connection. For each resolution, the viewer remained on 0.3.0 while the host changed in A B B A order. A is 0.3.0 and B is 0.3.2. All runs used Detail with automatic codec negotiation (VP8) and default ceilings. Each run generated 120 pointer movements and 20 wheel events. A video callback checked for the resulting marker in the video element. Ranges show extrema across per-run statistics.

| Generated source | Host | Presented fps | Wheel-to-marker P50 | P95 |
| --- | --- | ---: | ---: | ---: |
| 2560 × 1440 | A | 39.5–40.5 | 206.1–220.8 ms | 243.0–442.1 ms |
| 2560 × 1440 | B | 46.8–50.1 | 41.7–55.6 ms | 75.4–126.0 ms |
| 2560 × 1600 | A | 32.3–38.8 | 197.4–217.4 ms | 239.2–256.3 ms |
| 2560 × 1600 | B | 47.4–50.4 | 49.8–51.7 ms | 139.2–168.3 ms |

All A and B trials retained the source size. C used 0.3.2 at both ends. D used a 0.3.0 viewer with a 0.3.2 host in Motion and reached a long edge of 1600 pixels. C and D are separate in the data. These are small samples on shared hardware, with background workloads uncontrolled. Real capture, physical input, Skydive and matched two-machine UU comparisons remain untested.

On a Windows VM the 1920 × 1080 source delivered 26.0 presented fps with a median marker delay of 61.2 ms. The 2560 × 1600 source delivered 17.7 fps and ended at 1600 × 1000 with a median of 107.4 ms. Both missed the 30 fps goal. This run used a visible synthetic viewer on the VM. If callback throttling is detected, the harness excludes the presentation latency. Do not compare these results to the earlier hidden-window measurement.

## 0.3.3 development branch · Motion on Windows

[44 trials including repeat runs and bitrate controls](benchmarks/2026-12-15-windows-motion.json) · [Device simulation and file UI](https://github.com/Slldyd2077/LumaDesk/actions/runs/49544111528)

Two isolated Electron instances shared one Windows VM with four logical processors. Real WebRTC carried a synthetic scrolling document. Every trial used a fresh connection. Presented fps counts frames the video element submitted to the compositor.

1. [Eight exploratory trials](https://github.com/Slldyd2077/LumaDesk/actions/runs/49541306174/job/152530931276) compared VP8 and H.264 with a 2560 × 1600 source. The Windows job succeeded. A separate macOS job did not acquire a runner. VP8 at 1280 × 800 delivered 38.7 fps with a 48 fps ceiling and as little as 7.4 fps at 60.
2. [Twelve fixed trials](https://github.com/Slldyd2077/LumaDesk/actions/runs/49543210205) repeated six VP8 settings in mirrored order. With a 48 fps ceiling and a `detail` content hint, 1280 × 800 delivered 38.0 and 38.8 fps, while 1440 × 900 delivered 17.4 and 20.9. Results across VMs do not establish a universal resolution threshold.
3. [Eight adaptive runs](https://github.com/Slldyd2077/LumaDesk/actions/runs/49544111528/job/152540752585) left codec and scaling to the app. Each run contained 120 pointer movements and 20 wheel markers. Two source sizes and both quality modes ran in forward then reverse order. All negotiated VP8. The ranges below are extrema of per-run statistics over four runs per row.

| Scrolling source | Delivered picture | Presented fps | Wheel-to-marker P50 | P95 |
| --- | --- | ---: | ---: | ---: |
| 1920 × 1080 | 1280 × 720 | 36.6–40.4 | 44.3–57.4 ms | 75.2–103.3 ms |
| 2560 × 1600 | 1280 × 800 | 38.0–41.1 | 47.3–50.3 ms | 63.2–110.8 ms |

A Windows host reporting one to four logical processors and a source long edge of at least 1600 pixels starts with a 1280-pixel long edge and 48 fps ceiling unless the encoder reports efficient operation. Detail requests higher resolution after two still intervals. Motion keeps the smaller picture. A manual frame-rate setting disables this extra scaling. Congestion control still applies. Background previews are unchanged. Check moving text for reduced legibility.

Install Playwright Chromium and run `npm run test:quiet-display` to check actual received sizes during movement, stillness and resumed input. This local Chromium test simulates the Windows hardware profile. Physical capture, application processing and monitor scanout remain unmeasured. The results cannot establish a real-device minimum, UU performance or Skydive task success.

### Second adaptive series and installed application

Across both adaptive series, **15/16** runs exceeded 30 presented fps. In the [repeat series](https://github.com/Slldyd2077/LumaDesk/actions/runs/49546939330) with identical runtime code, the first 2560 × 1600 trial delivered just **10.8 fps**. Wheel-to-marker P50 was **155.1 ms** and P95 was 258.2 ms. The other seven runs reached 37.2–40.9 fps. The slow run reported roughly 43 source fps and an encoder target of 1.17–1.75 Mbps. These observations alone cannot isolate a cause.

A [separate Windows installation run](https://github.com/Slldyd2077/LumaDesk/actions/runs/49545021104) delivered 38.3 and 40.8 fps from the 1080p and 1600p sources at 1280 × 720 and 1280 × 800. Median marker delays were 46.9 and 62.9 ms. These two trials are separate from the sixteen adaptive runs.

On a local Mac, fixed VP8 at 1280 × 800 with a 48 fps target delivered 16.9–17.0 fps at a 1.3 Mbps ceiling and 25.1–28.6 fps at 2 Mbps. Reducing the long edge to 1152 pixels at 1.3 Mbps yielded only 10.7–10.9 fps. Lower resolution does not always help. Reproduce a controlled case with `LUMA_WIDTH=2560 LUMA_HEIGHT=1600 LUMA_CODEC=VP8 LUMA_PROBE_EDGE=1280 LUMA_PROBE_RATE=48 LUMA_PROBE_MBPS=1.3 npm run test:latency`. Fixed ceilings are experimental controls. They cannot reproduce the field network.

## Summarize a field report locally

Note the elapsed times at the beginning and end of the operation. After exporting a report, run `node scripts/diagnostics.cjs report.json 15 30` from the repository root to summarize samples ending between 15 and 30 seconds. Omit both numbers for the whole report. No npm dependencies or network connections are required. Switching displays restarts the elapsed clock.

Percentiles describe sampling intervals. Missing fields stay missing. Zero-fps intervals still count, so select a motion interval explicitly. Divide `intervalsAtLeast30` by `fps.presentedFps.samples` to obtain the share of intervals reaching 30 fps. Neither the input receipt nor the next frame proves that an application completed an action.
