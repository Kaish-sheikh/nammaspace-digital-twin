# NammaSpace Walkthrough Narration Script (~3:45 – 4:00)

**Speaker:** Kaish Sheikh (`Guru Nanak Public School, Sector-21, Rourkela`)  
**Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish  
**File Name:** `walkthrough_video_TM-F5DDFC6439C.mp4` (Target duration: 3:30 – 4:00)  

*(Tip: Speak in a relaxed, friendly, and conversational tone, just like talking to a friend or judge. Follow the `[action tags]` on your screen as you speak.)*

---

### Part 1: Intro & What You're Looking At (0:00 – 0:40)

**[Start on your desktop showing your browser or Google Drive folder]**
> "Hey everyone! I'm Kaish Sheikh from Team Kaish — Team ID TM-F5DDFC6439C — and I'm a student at Guru Nanak Public School in Rourkela. This is my Round 2 submission for Namma Space: our high-performance 3D Gaussian Splatting digital twin, running 100% inside the browser at locked 60 frames per second."

**[Open `https://nammaspace-digital-twin.vercel.app` (or `localhost:5173/`)]**
> "Right as you open the link, it drops you directly into our brand-new Apartment digital twin. It streams nearly 3 million Gaussian splats in just a couple seconds — no heavy downloads, no installs, and no fancy GPU required."

---

### Part 2: How I Captured the Apartment on My Phone (0:40 – 1:30)

**[Show `capture_log.xlsx` or one of the raw 4K MP4 videos in your `raw_capture/` folder]**
> "To capture this space, I didn't have any expensive LiDAR gear — just my everyday OnePlus 9R phone. I locked the exposure and shot unedited 4K video across eight carefully planned passes."
>
> "First, I did a quick walkthrough scan and an evening lighting check to understand how the indoor lights bounce off the walls. Then I did my main multi-height passes: an eye-level pass through the foyer and living room, a close-up pass around the modular kitchen counters and dining set, and an eight-minute continuous loop that tied all six rooms together with tons of overlap."
>
> "To finish it off, I did dedicated passes for the bedroom and study desk, an upward-angled pass for the ceiling fixtures, and a downward pass for the floor tiles and door sills — capturing over thirty-eight minutes of raw 4K footage."

**[Switch back to the browser showing the loading screen or canvas]**
> "I trained the radiance field using Postshot with Splat3 at a hundred thousand steps, ending up with 2.98 million splats. Then I wrote a custom Python script using RANSAC plane fitting to level the floor perfectly so Y equals zero is the ground. Finally, I packed it into an optimized 68-megabyte `.ksplat` file — well under GitHub's 100MB limit."

---

### Part 3: Live Walkthrough & Collision Sliding (1:30 – 2:30)

**[Click "ENTER DIGITAL TWIN" and begin walking with `WASD`]**
> "Alright, let's step inside! We spawn right in the Arrival Foyer at natural human eye level. You can look around with your mouse and walk using WASD, exactly like a first-person game."

**[Walk forward through the open entrance hallway into the Living Lounge]**
> "Walking through the entrance hallway brings us right into the central living lounge. The corridor is nice and wide, completely clear of snags."

**[Walk directly into the edge of the Sectional Sofa to show smooth sliding]**
> "Now watch what happens when I walk straight into the sectional sofa or along the walls — you don't glitch through the furniture or get trapped in corners. I built a continuous 2D sliding collision solver that pushes your camera smoothly along the obstacle's tangent, so moving around feels completely natural."

**[Turn north into the Modular Chef Kitchen and Dining Concourse]**
> "Heading over here, we have the dining concourse and the modular chef kitchen, with the quartz countertops, induction hob, and fridge — all mapped with authentic physical boundaries."

---

### Part 4: 2D Blueprint, Minimap & A* Navigation (2:30 – 3:20)

**[Press `Shift+M` to open the 2D Architectural CAD Blueprint Modal]**
> "If you press `Shift+M`, the full 2D Architectural CAD Blueprint pops right up. You can see all six functional zones color-coded: the Foyer, Dining Concourse, Modular Kitchen, Living Lounge, Master Bedroom, and Study Alcove. You can pan and zoom, or just click any room to teleport there instantly."

**[Press `Esc` to close Blueprint, then press `/` to open search and type "Master Bedroom"]**
> "Pressing `/` opens our instant spatial search. Let's type 'Master Bedroom' and hit Navigate."

**[Show glowing AR floor ribbon and top-right GPS radar as you walk toward the bedroom]**
> "Notice the glowing AR ribbon drawn along the floor. That's powered by an 8-connected obstacle-avoiding A* pathfinder with a 35-centimeter clearance margin so you never clip corners. And check out the top-right corner — our GTA-style mini-map radar and GPS banner track your heading and update your walking distance in real time."

---

### Part 5: Aerial Views & Dual Environment Switcher (3:20 – 4:00)

**[Press `V` for Dollhouse Orbit Mode]**
> "Pressing `V` lifts us up into Dollhouse Orbit mode, giving you a full aerial bird's-eye view of the entire apartment layout."

**[Press `C` to show collision toggle]**
> "Pressing `C` toggles collision off if you want to fly right up to furniture for a close inspection, while always keeping you inside the outer property boundary."

**[Click the "My Floor (3.05M)" button in the top navbar]**
> "And the best part: with one click on the top switcher, we can seamlessly switch over to our 3.05-million splat My Floor digital twin, featuring its 22.5-degree rotated real-world floorplan. Both digital twins are live, interactive, and rock-solid on Vercel."

**[Quick closing]**
> "Thank you so much to the IIT Bombay Techfest team for this opportunity! I'm Kaish Sheikh from Team Kaish, Team ID TM-F5DDFC6439C."
