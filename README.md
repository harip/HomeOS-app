# HomeOS

An iPhone and iPad app that scans rooms with the camera and LiDAR, draws a floor plan and a 3D model, lets you try out a redesign, and exports files for sharing and 3D printing.

It is an early test version, not a finished product.

![Six screens of the app with a made-up sample home](docs/app-screens.png)

## What it does

- **One room or the whole house.** In whole house mode you only walk. One scan is cut into rooms at the end.
- **Shows what is missing.** An arrow and a blue shade point at walls the phone hasn't seen.
- **Plan and 3D.** A measured plan, and a 3D view with full or cut walls.
- **Redesign.** Change walls, doors, windows and furniture on a copy. The scan itself never changes.
- **Export.** PDF, PNG, USDZ and STL.

Scans stay on the device unless you share them.

## How it's built

| Path | Contents |
| --- | --- |
| `app/src/home/` | The room, plan and design rules in plain TypeScript, with tests |
| `app/src/screens/`, `app/src/ui/` | The React Native screens |
| `app/modules/home-scanner/` | The Swift module: RoomPlan scanning, coverage, 3D and drawing |
| `docs/scanning.md` | What Apple's RoomPlan can and can't do, and how this app uses it |
| `DESIGN.md` | The design rules |

## Run it

You need a Mac with Xcode. Scanning needs an iPhone Pro or iPad Pro with LiDAR on iOS 17 or later. In the Simulator, development builds play a sample home instead.

```bash
cd app
npm install
npx expo run:ios
```

To run it on your own device, choose your own team and bundle identifier in Xcode.

## Check it

```bash
npx tsc --noEmit
npm test
npm run test:coverage
```
