# Room scanning: what is possible

Checked on 2026-12-26 against Apple's documentation, the iOS 27.2 SDK in Xcode 27.2, and the current npm packages. Nothing here has been tested on a phone yet. Lines marked **Guess** or **Untested** need proof.

## Which Apple technology

**RoomPlan** is Apple's room scanning framework, and we found no newer replacement. It combines the camera, LiDAR and ARKit. Its public Swift interface in the iOS 27.2 SDK lists nothing newer than iOS 17, which added joining several rooms.

It needs an iPhone or iPad with LiDAR. On iPhone that means the Pro and Pro Max models from iPhone 12 Pro to iPhone 18 Pro. On iPad it means iPad Pro: 11-inch from the 2nd generation, 12.9-inch from the 4th, and 13-inch. It can't scan in the Simulator.

## What was asked, and what we can promise

| Request | What RoomPlan gives | The gap |
| --- | --- | --- |
| Scan a room with the camera | Live scanning with on-screen guidance | None for supported iPhones |
| Capture it accurately | Measured walls, doors, windows, openings and floors | Apple publishes no measurement tolerance that we could find. We must test against a laser measure or tape |
| No problems on a double scan | Rooms can share one coordinate system | We found no built-in "you already scanned this" check. We build it |
| Capture all details | 16 object types, such as bed, sofa, sink, stove and stairs, as sized boxes | No ceilings, sockets, switches, lights, small items, paint, texture or photos. Those need extra work |
| See live 3D while scanning | Apple's scan view draws outlines over the camera and a small 3D model at the bottom | The model's position can't be set, only turned on or off |
| Floor plan building live in the lower right | Live room data during the scan | Apple provides no 2D plan. We draw it |
| Export as STL | USD and USDZ files | RoomPlan has no STL export, and a direct conversion may not be printable. We build the print model ourselves |
| Join rooms while walking | `StructureBuilder` merges scanned rooms into one home | Each scan is one room. In whole house mode the app ends and starts them for the person. Tracking must continue or be restored |

## Apple's stated limits

- A room of up to about 9 by 9 m (30 by 30 ft).
- Up to about 186 square m (2,000 square ft) in total when joining rooms.
- Joining works best in a single-floor home with one to four bedrooms. The documentation says rooms on different floors are supported.
- Light of at least 50 lux, about a living room at night.
- Full-height mirrors, glass and high ceilings are difficult.
- Avoid repeated scans and single scans over 5 minutes, because of battery and heat.

## Known problems

- **Crashes on iOS 27.** Several developers report RoomPlan crashing during live scans on iOS 27.0 to 27.2.1. One can reproduce it in a bare test app. Two of the reports mention rooms with fireplaces. The thread showed no fix from Apple when we checked. We can't catch this crash, so every finished room must be saved before the next one starts.
- **Scene size errors.** Developers report `exceedSceneSizeLimit` even in normal use. An Apple engineer said in March 2025 that Apple knew of the issue and had no recommended workaround.
- **Lost tracking.** If the app goes to the background or loses its place, the phone must recognize a previously scanned area before new rooms will line up.

## How we handle a double scan

1. **Same room, same scan:** RoomPlan keeps updating one room model as the phone moves. **Untested:** whether walking over the same area twice stays clean.
2. **Same room, new scan:** before saving, compare its floor outline and height with every saved room. If they overlap strongly, don't add a room. Ask: "This looks like Kitchen. Replace it, keep the old scan, or save as a different room?"
3. **Partial overlap:** this happens in open-plan spaces or after walking through a doorway. Show the overlap and let the person choose. Never merge silently.
4. **Different floors:** compare height as well, so a bedroom above a kitchen isn't treated as a duplicate.
5. **Not lined up:** if tracking wasn't restored, positions can't be compared. Ask the person to return to a scanned room first.

Each room has our own permanent ID, because a new scan gets a new RoomPlan ID. Replacing a scan keeps the room's name, notes and photos, and keeps the old version until the person deletes it.

**Built on 2026-12-27** in `app/src/home/overlap.ts`, with sample rooms only.

**Guess:** start by flagging an overlap of 60% of the smaller room, then tune it with real scans.

## How we join rooms

1. Keep one AR session running from room to room by stopping each scan with `stop(pauseARSession: false)`. That alone doesn't keep the coordinates: on a real phone, each new scan moved the zero point to the phone. `Origin.swift` measures that and moves the scan back.
2. After each room, save the raw scan, the finished room and the AR world map.
3. After an interruption, load the world map and guide the person back to a scanned room until tracking is restored.
4. Merge with `StructureBuilder` after each room, so problems show up early.
5. If merging fails, keep the separate rooms and explain what to do. Never discard a scan.

## Whole house: just walking

The scan runs without a stop while the person walks. When it ends, the app cuts it into rooms. Rewritten on 2026-12-28 after a failed walk on a phone, in `app/src/home/walk.ts`, `split.ts` and `WalkScreen.tsx`. **Untested** on a phone in this form.

**What went wrong before:** builds 4 to 10 ended the scan at each doorway and began a new one. In the phone's log, once the first room had ended, the next room was started and stopped over and over, each time for about 1 to 2 seconds, so it was hardly recorded. The app thought the phone was back in the first room. The recognizer also misread part of that room, which helped end it early. Don't go back to ending scans at doorways.

1. One RoomPlan scan takes in every room on the way. Nothing about where the phone is ends it, except the stairs (1.7 m up or down) and the limits in step 5.
2. After "I'm done", walls, doors and the gaps the person walked through divide the plan into closed areas. Each area the person walked in is a room. A shallow area beside a door is a closet, even if nobody stepped in, unless the person walked through it from one door to another.
3. If the person walked where the walls don't close, the nearest loose wall ends are joined, first up to 1.9 m, then 3 m, then 4.5 m. A join wider than a doorway never crosses the person's path. Both walls first go on in their own direction until they meet, because homes have square corners. A straight line between the ends is the second choice.
   A narrow passage at a wall corner (at most 1.9 m, walked through) also divides rooms, because RoomPlan misses doors that stand open. A narrow room between doors is a Hallway.
4. What still doesn't close is closed with the outline of what was seen and walked, only where no other room is, and cut again. Such rooms are half as sure, so a better scan wins.
5. Apple advises at most 5 minutes and about 9 by 9 m a scan. After 4 minutes or 9 m the app waits for a doorway and then starts a fresh scan. After 5.5 minutes or 14 m it does so anywhere.
6. The arrow only points at what no wall hides (`inSight` in `Coverage.swift`), so it doesn't send the person back through a wall. When all in sight is seen, it points to a door the person hasn't been through.
7. **Names:** RoomPlan's label first, then furniture (a bed means bedroom), then the image recognizer built into iOS (`Sight.swift`, about once a second, off when the phone is hot). The recognizer only names rooms. It never decides where one ends. No picture is kept or leaves the phone.
8. If a room is scanned twice, with 60% overlap, the scan that saw more is used and the other is kept with it.

**Continue scan** (added 2026-12-28, `src/home/resume.ts`): the button on a home's page goes on with that home, also days later. The phone first has to recognize a room it scanned, using the saved place file, so the person starts in one. A finished room that is seen again isn't added twice. A room that was left halfway, such as a hall, is put together with the new scan and cut again. It keeps its name, and its first scan stays under "others". If the two scans don't fit together, both stay as they were. If much of the furniture has moved or the light is very different, the phone may not find its place. **Untested** on a phone.

What this means for the person:

- An open kitchen and living room with no doorway count as one room.
- Rooms get their final shape at the end, not while walking. The number shown during the walk is an estimate.
- Very large homes may be less accurate. magicplan warns against scanning several rooms in one go with RoomPlan, see below. We chose it anyway, because stopping at doorways failed on a real phone.
- Switching apps loses the phone's place. The app then asks the person to point at a finished room.

The limits are first guesses. `houses.test.ts` walks through pretend houses with faults, but the faults are our guesses, not recordings. From build 13 every walk is recorded and can be replayed on the Mac with `npm run replay`. Logs from builds 11 and 12 have a "Shape" line that can be replayed too.

### How other apps change rooms

Checked on 2026-12-28, because many apps already do this. From their own help pages, not tried by us.

| App | Engine | How rooms change |
| --- | --- | --- |
| magicplan Auto-Scan | Apple's RoomPlan, like ours | The person taps the record button to end a room and again to begin the next. The camera session stays open. Its FAQ warns against scanning several rooms in one go |
| Polycam Space Mode | LiDAR mesh plus a floor plan | One continuous scan. All doors open before starting, and not moved during it |
| CubiCasa | Its own | One continuous walk. The scan is uploaded and turned into a plan on their servers. It has an iOS SDK, but the conversion API is for enterprise customers and no price is published |

Apple's advice (developer forum, August 2026): several scans rather than one large one, each up to about 30 by 30 ft and 5 minutes, and about 2,000 sq ft in total.

So we found no RoomPlan app that promises to notice rooms by itself. We keep it automatic anyway, so there is nothing to tap.

Sources: https://help.magicplan.app/auto-scan-your-floor-plan, https://help.magicplan.app/autoscan-faq, https://learn.poly.cam/hc/en-us/articles/36655587097620, https://www.cubi.casa/developers/, https://developer.apple.com/forums/thread/840438

## Knowing when a room is covered

RoomPlan doesn't report coverage, so we work it out in `Coverage.swift`. Walls, and the gaps where a wall is still missing, are split into 30 cm patches, and a patch counts once the camera has seen it well. Unseen patches are shaded blue over the camera. **Untested** on a phone.

## Live view while scanning

*Built with our own 3D model, with Apple's turned off, so it can't collide with the floor plan.*

- **3D:** start with the model built into Apple's `RoomCaptureView`. It shows the room being scanned. If it collides with the floor plan, turn it off with `isModelEnabled` and draw our own 3D model from the live room data.
- **Floor plan:** RoomPlan sends an updated room as the scan progresses. The scanner module passes it to React Native a few times a second, and our floor plan component redraws. Rooms already finished stay on the plan, so the whole home grows as the person walks.
- **Expect changes:** walls can move or disappear while RoomPlan refines them. The final plan comes from the finished room, not the live one.
- **Untested:** smoothness and heat with both views running.

## Export

| File | How | Notes |
| --- | --- | --- |
| USDZ | Directly from RoomPlan | Keeps the most information |
| JSON | Directly from RoomPlan's data | For other software and backups |
| STL | Built from our own home model | Shape only, for 3D printing |
| PDF, PNG | From our floor plan drawing | |

STL keeps no room names, object types, colors or units. We write it in millimeters and say so in the app.

## 3D printing

- **Closed walls:** a printer needs every wall to be a closed solid, without gaps or overlapping duplicates. A scan records wall surfaces from inside each room, so it can't be relied on for this. We build solids from the joined home.
- **Wall thickness:** the scan doesn't state it. Between two scanned rooms we can estimate it from the gap. **Guess:** use 12 cm for inside walls and 20 cm for outside walls when it isn't known.
- **Scale:** offer 1:50 and 1:100. A 12 m home is 24 cm long at 1:50 and 12 cm at 1:100. If it's larger than the printer, split it into parts.
- **Minimum:** published advice for common home printers ranges from about 0.8 to 2 mm. Start at 1.2 mm. A 12 cm wall is exactly 1.2 mm at 1:100, so thinner walls must be thickened.
- **Shape:** add a base plate and leave off the ceiling, so the rooms are visible. Leave out furniture by default.
- **Direct conversion:** Apple's Model I/O can turn USD into STL. It kept size and position in a Mac test with two boxes. It's a fallback for design software, not the print path.

## Releasing to other people

- Apple's list of device requirements has no entry for LiDAR, so people without it can still install the app. It must check, explain, and offer something useful.
- Apple's review rules say data from depth tools such as ARKit can't be used for advertising, marketing or data mining.
- The App Store and TestFlight need a paid Apple Developer membership.

## Capturing more detail

In order of effort:

1. **Room model:** RoomPlan's walls, openings and objects.
2. **Pinned photos and notes:** the person photographs a socket, appliance or label, and the app stores its position. This is the proposed first version of "all details".
3. **3D surface mesh:** ARKit can build one with LiDAR. **Untested:** whether it runs well alongside RoomPlan.
4. **Model of the home's own surfaces, from photos:** a separate project. Not planned. The lifelike 3D view uses example materials instead.

## React Native

RoomPlan is a Swift framework, so React Native needs a native bridge.

| Option | For | Against |
| --- | --- | --- |
| `expo-roomplan` 1.3.3 (MIT, updated 2026-12-05) | Working scan view, can add rooms, merges them and exports USDZ and JSON | Its Swift source has no world map saving or tracking recovery, and gives no hook to check for a duplicate room before merging |
| Our own Swift module, built with Expo Modules | Full control of saving, recovery, duplicate checks and photos | More Swift to write and maintain |

**Proposal:** write our own small module and use `expo-roomplan` as a reference. Use the current Expo Modules API, because version 2.0 is in beta. The app needs a development build, since Expo Go can't load custom native code.

## Sources

- RoomPlan: https://developer.apple.com/documentation/roomplan
- Joining rooms: https://developer.apple.com/documentation/roomplan/scanning-the-rooms-of-a-single-structure
- Room limits, WWDC22: https://developer.apple.com/videos/play/wwdc2022/10127/
- Joining limits, WWDC23: https://developer.apple.com/videos/play/wwdc2023/10192/
- iPads with LiDAR: https://support.apple.com/guide/ipad/aside/ipad8a95fdc0/ipados
- iPhones with LiDAR: https://support.apple.com/guide/iphone/aside/iphc07537a89/ios
- iOS 27 crash reports: https://developer.apple.com/forums/thread/855198
- Scene size errors: https://developer.apple.com/forums/thread/775945
- Live 3D model setting: https://developer.apple.com/documentation/roomplan/roomcaptureview/ismodelenabled
- App Store review rules: https://developer.apple.com/app-store/review/guidelines/
- Device requirements: https://developer.apple.com/support/required-device-capabilities/
- Wall thickness for printing: https://formlabs.com/blog/minimum-wall-thickness-3d-printing/ and https://www.hubs.com/knowledge-base/3d-printing-geometry-restrictions/ (read as search summaries)
- STL support: https://developer.apple.com/documentation/modelio/mdlasset/canexportfileextension(_:)
- expo-roomplan: https://github.com/fordat/expo-roomplan
- Expo Modules: https://docs.expo.dev/modules/overview/
