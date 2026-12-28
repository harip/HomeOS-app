---
version: alpha
name: HomeOS
description: Minimal, modern iPhone and iPad app with the feel of Apple's design guidelines.
colors:
  primary: "#0066CC"
  on-primary: "#FFFFFF"
  primary-pressed: "#0055AA"
  light:
    surface: "#FAFBFD"
    haze-blue: "#E6EFFB"
    haze-teal: "#E8F3F6"
    haze-violet: "#F0ECF9"
    surface-container: "#FFFFFF"
    glass: "rgba(255, 255, 255, 0.6)"
    glass-edge: "rgba(255, 255, 255, 0.95)"
    glass-sheet: "rgba(250, 250, 252, 0.84)"
    fill-control: "rgba(118, 118, 128, 0.12)"
    on-surface: "#000000"
    on-surface-muted: "#6E6E73"
    accent-text: "#0062C4"
    separator: "rgba(60, 60, 67, 0.2)"
    control-border: "#86868B"
    error: "#C41E26"
    success: "#1E7B34"
    warning: "#8A5300"
  dark:
    surface: "#000000"
    surface-container: "#1C1C1E"
    glass: "rgba(28, 28, 30, 0.5)"
    glass-edge: "rgba(255, 255, 255, 0.16)"
    on-surface: "#F5F5F7"
    on-surface-muted: "#A1A1A6"
    accent-text: "#5CB8FF"
    separator: "#38383A"
    control-border: "#7C7C80"
    error: "#FF6961"
    success: "#30D158"
    warning: "#FFD60A"
typography:
  headline-lg:
    fontFamily: system-ui, sans-serif
    fontSize: 34px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.022em
  headline-md:
    fontFamily: system-ui, sans-serif
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.21
    letterSpacing: -0.02em
  section:
    fontFamily: system-ui, sans-serif
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.015em
  title:
    fontFamily: system-ui, sans-serif
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.01em
  body-md:
    fontFamily: system-ui, sans-serif
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.47
    letterSpacing: -0.01em
  body-sm:
    fontFamily: system-ui, sans-serif
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: -0.01em
  label-sm:
    fontFamily: system-ui, sans-serif
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.38
rounded:
  sm: 8px
  md: 12px
  lg: 18px
  xl: 28px
  full: 9999px
blur:
  control: 24px
  panel: 30px
  sheet: 40px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.title}"
    rounded: "{rounded.full}"
    height: 52px
    padding: 0 20px
  button-primary-pressed:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.on-primary}"
  button-secondary-light:
    backgroundColor: "{colors.light.glass}"
    textColor: "{colors.light.accent-text}"
    typography: "{typography.title}"
    rounded: "{rounded.full}"
    height: 44px
  button-secondary-dark:
    backgroundColor: "{colors.dark.glass}"
    textColor: "{colors.dark.accent-text}"
    typography: "{typography.title}"
    rounded: "{rounded.full}"
    height: 44px
  page-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface}"
  page-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
  group-light:
    backgroundColor: "{colors.light.glass}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  group-dark:
    backgroundColor: "{colors.dark.glass}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  sheet-light:
    backgroundColor: "{colors.light.glass-sheet}"
    textColor: "{colors.light.on-surface}"
    rounded: "{rounded.xl}"
  camera-control:
    backgroundColor: "{colors.dark.glass}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
  input-light:
    backgroundColor: "{colors.light.surface-container}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 44px
  input-dark:
    backgroundColor: "{colors.dark.surface-container}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 44px
---

# HomeOS design

## Overview

The UI is minimal, modern and Apple themed. That means the feel of Apple's interface guidelines: content first, clear hierarchy, familiar controls, generous space and little decoration. It doesn't mean using Apple's logos, product images or app designs.

**Second version, December 27, 2026.** HomeOS scans rooms with LiDAR, using Apple's RoomPlan. It has a glass finish and a very light background.

**Platform.** HomeOS is an iPhone and iPad app built with React Native. On iPad, use the extra width for a plan beside its details, not for larger controls. Use iOS navigation, sheets, menus, switches and alerts through native components, not lookalikes drawn in JavaScript. One `px` in the tokens means one point on iOS.

When a rule doesn't cover something, choose the option with fewer elements, as long as the next action stays obvious.

## Colors

Neutrals carry the interface, and one blue marks what people can act on.

- **Primary** fills the main action. Use `accent-text` for links and text buttons, because it changes between light and dark mode.
- **Surface** is the page. In light mode, place the three **haze** colors behind the content as large, very faint blurred areas. If the haze reads as a color, it's too strong.
- **Glass** is the finish for groups, lists and secondary buttons, with **glass-edge** as a thin bright line around it. **Glass-sheet** is the light sheet color. **Fill-control** is the quiet fill of small controls, such as a segmented control.
- **Surface container** is the solid background for fields, and replaces glass when transparency is reduced.
- Dark mode has no haze, glass-sheet or fill-control value yet. Until it does, use the plain surface, and surface container for sheets and controls.
- **On-surface** is for main text and **on-surface-muted** for supporting text.
- **Separator** is decorative. Use **control-border** where the edge is needed to recognize a control.
- **Error, success and warning** are for text and icons on the surface, surface container or glass. Always pair them with words or a symbol.

Support light and dark mode. The app is light by default, whatever the phone is set to, and dark mode is a switch in Settings. Text needs a contrast ratio of at least 4.5:1, and control edges and meaningful icons at least 3:1. For see-through colors, measure against the darkest and lightest thing that can be behind them.

## Typography

Use the platform's own system font. This gives San Francisco on Apple devices and the native font elsewhere. Don't bundle or upload San Francisco, because Apple's license limits its use.

Letter spacing is slightly tight from 15px up, and tighter as text gets larger. Use `headline-md` for a sheet or secondary screen title, and `section` for a heading above a group.

Build hierarchy with size, weight and space before color. Use one `headline-lg` per screen, and at most three text styles in one group. Text must grow with the person's text size setting without being cut off. Treat the sizes as the defaults, and scale them with Dynamic Type.

## Layout

- Use the spacing scale. `md` is the default gap inside a group and `xl` the default gap between groups.
- Start with one column. Add a sidebar or second column only when there's room and it saves a step.
- Use screen margins of `md` on narrow screens and `lg` or more on wide ones. Keep reading text to about 70 characters a line.
- Align content to a shared left edge, or right edge in right-to-left languages.
- Respect safe areas, and keep the main action easy to reach on touch screens.

## Elevation & Depth

Glass is the house finish. Separate content with space first, then glass, then a separator.

- **Groups and lists** use `glass` with a thin `glass-edge` line and a soft, cool shadow.
- **Sheets** are frosted over the camera or 3D model. Darken the screen behind only slightly.
- **Camera controls** use the dark `glass` color in both light and dark mode.
- **Blur:** `control` for buttons and camera controls, `panel` for groups and lists, and `sheet` for sheets.
- **One level only.** Never put glass inside glass. An item inside a glass group or sheet is plain, or uses `fill-control`.
- **Reduced transparency:** use solid `surface-container` when the person has asked for less transparency or the device doesn't support it.
- **Text over the camera or 3D model:** the background can be any brightness, so the glass values are a minimum there. Behind white text on dark glass, raise the opacity to at least 0.65. Behind muted or accent text on a light sheet, raise it to at least 0.96, or use `on-surface` text.

Let iOS supply Liquid Glass through its own bars and controls.

## Shapes

Corners are soft and consistent: `sm` for small items, `md` for fields, `lg` for groups, `xl` for sheets, and `full` for buttons. A shape inside another has the smaller radius.

## Motion & Micro-interaction

Motion confirms an action or shows where something came from. Nothing loops or moves for decoration. When the person has asked for reduced motion, replace movement with a short fade or no animation.

## Voice & Content Strategy

- Write short, calm, plain sentences in sentence case.
- Name buttons with the action, such as "Add room", not "OK" or "Submit".
- An empty screen says what belongs there and offers one way to begin.
- An error says what happened and what to do next.
- Use one name for each thing in the interface: **space**, **room**, **scan**, **design** and **pin**.

## Components

Use the platform's standard control when one exists. Custom controls need a reason.

- **Buttons:** one primary button per screen or sheet. It is a 52px blue capsule with a light highlight along the top and a soft blue shadow. Others are secondary or text buttons. Secondary buttons are glass capsules, or `fill-control` capsules inside a glass group or sheet. A destructive action uses the error color, names what it affects, and offers undo or asks for confirmation.
- **Touch size:** at least 44 by 44, even when the visible shape is smaller.
- **Lists:** prefer a simple grouped list to a grid of cards. Each row has one title, with at most one supporting line and one trailing item.
- **Fields:** keep a visible label above the field. A placeholder doesn't replace it. Show errors beside the field in words.
- **Navigation:** show the few main destinations and mark the current one with more than color.
- **Icons:** use one simple outline set, with labels where the meaning isn't obvious. Use SF Symbols, since this is an iOS app, and check their license before release.
- **Scan screen:** the camera view fills the screen, using Apple's scanning view with our own guidance. Show only the room name, the coverage ring, the 3D model, the floor plan, a way to finish the room, and a way to stop. Keep controls off the center, give text over the camera a solid or strongly blurred background, and never depend on color alone.
- **First choice:** the first screen asks "What do you want to scan?" with two large blue buttons, Whole house and One room. This is the one place with two primary buttons.
- **Whole house scan:** a kid must be able to do it. The scan never stops at a doorway. Rooms are separated at the end. Nothing to tap but "I'm done" and the X. There is no New room button, on purpose. No questions during the walk, and messages of a few words, such as "All seen! Walk to the next room."
- **3D view of a home:** one switch with Full walls, Cut walls and Plan. Cutting never moves the camera. One finger turns, two move, a pinch zooms, and three small buttons do the same. Materials look real but are examples, so never call them the home's own. Small live pictures while scanning stay plain.
- **Deleting:** use a red text button that names what goes, such as "Delete this room", at the end of the page. In the list, a red "Delete" beside the heading turns every row into a delete button with a trash symbol, until "Done". Always ask first, and say it can't be undone.
- **Arrow:** while scanning, a blue arrow slides along a white line toward a ring in the middle of the screen, like taking a panorama. The bubble says the same in words. There is no voice. Show one arrow at a time, and none when there's nothing to point at.
- **Live views:** the 3D model of the current room stays at the bottom, and a small floor plan of the whole home sits in the lower right corner. They never overlap each other, the buttons or the guidance. Tapping the plan enlarges it. In the plan, mark the current room with a heavier line as well as the accent color.
- **Scan messages:** give one instruction at a time, such as "Move slower" or "Return to the kitchen to continue". Say when a room is saved.
- **Measurements:** show units, and mark each size as scanned or measured by hand.
- **Double scan:** show the old and new room outlines together. Offer to replace, keep the old scan, or save as a different room. Never replace without asking, except in a whole house scan, where the fuller scan is used and the other is kept.
- **Existing home and designs:** always show which one is open, in words. Keep them visually related but never identical. Offer a before and after view.
- **Design editor:** put the drawing first and show tools only for the selected item. Undo is always visible. Support exact sizes by typing as well as dragging, and allow edits on the 2D plan as well as in 3D.
- **Blueprints:** use dark lines on white with thin dimension lines, so they print clearly. Don't use a blue background by default.
- **States:** design default, pressed, focused, disabled, loading, empty and error. Keyboard focus is always visible.

## Do's and Don'ts

- Do remove anything that doesn't help with the screen's main task.
- Do show important information directly, even on a minimal screen.
- Do check light mode, dark mode and large text.
- Do keep the background very light. If the haze reads as a color, it's too strong.
- Don't put glass inside glass.
- Don't use glow, heavy gradients, or glass behind long body text.
- Don't put cards inside cards.
- Don't rely on color, hover or a gesture as the only way to understand or do something.
- Don't copy Apple's logos, artwork or app layouts.

## Sources

Checked on 2026-12-26. Apple's guidance informed the 44-point control size and the contrast minimum. The palette, scales and use of glass on content are our own choices. Apple's materials guidance keeps Liquid Glass to controls and navigation, so our glass groups are a deliberate difference.

- https://developer.apple.com/design/human-interface-guidelines/accessibility
- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.apple.com/design/human-interface-guidelines/typography
- https://developer.apple.com/fonts/
- https://github.com/google-labs-code/design.md
