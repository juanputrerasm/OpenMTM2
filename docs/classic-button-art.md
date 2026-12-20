# Making a classic menu button

For Options we used the multiplayer Connect button as the reference. The full strip gives the image editor the steel grain, bevels, lettering and interaction states in one pass.

1. Extract `UI\CONBTN.BMP` from the installed game's UI.POD into a temporary directory. Work on a copy and leave the POD untouched.
2. Give the entire vertical strip to Image Gen as an **image edit**. A reusable prompt follows.

   > Change only the word Connect to Options in every frame. Preserve the centered italic lettering, fine horizontal brushed steel grain, rectangular bevels and original proportions. Keep four equally sized frames stacked edge to edge in the original order. Keep the normal black lettering, depressed green glow, blue hover lettering and cracked disabled face. No margins, gaps or extra background.

3. Inspect all four frames for consistent edges and spelling. Keep a high-resolution PNG in both games at `assets/ui/OPTNBTN.png`. This strip is 344 × 320, with four 344 × 80 frames. Keep the height divisible by four so adjacent states never bleed together.
4. Set the display size separately. Options spans three 20-pixel controls and two 2-pixel gaps (64 × 19 stage pixels). Keep the middle half at 40 pixels and scale only the steel ends to 12 pixels each so the letters stay proportional. Check the hit area and artwork together at normal and enlarged sizes.
5. For a new filename, update the web frame loader and installation asset lists, plus the native bundled UI loader. Check the real development server and rebuilt desktop app. Verify hover, press, drag-off cancellation and release, and check clearance above Shallow in Garage.
