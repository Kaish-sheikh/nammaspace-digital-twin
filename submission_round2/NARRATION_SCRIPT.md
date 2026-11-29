# Super Easy & Casual Narration Script (~3:30 to 4:00 minutes)

**Speaker:** Kaish Sheikh (`Guru Nanak Public School, Sector-21, Rourkela`)  
**Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish  
**File Name:** `walkthrough_video_TM-F5DDFC6439C.mp4`

> 💡 **Kaish's Speaking Tips:**
> - Speak naturally, just like explaining a cool game to a friend.
> - Take a breath at each bullet point.
> - Keep your pace steady and relaxed — you have plenty of time!

---

### 1. Introduction (0:00 – 0:35)

**[Show screen / browser window]**

"Hi everyone! My name is Kaish Sheikh from Team Kaish, Team ID **TM-F5DDFC6439C**. I am a student at Guru Nanak Public School in Rourkela.

Today, I’m excited to show you our Round 2 project for NammaSpace — a real-time 3D Gaussian Splatting digital twin that runs right inside your web browser at a smooth 60 frames per second."

**[Show the live site loading]**

"When you open the website, it loads our brand-new Apartment twin in just a few seconds. There are almost 3 million 3D splats here, but you don't need any download or expensive graphics card to explore it."

---

### 2. How I Captured the Space (0:35 – 1:20)

**[Show the raw video files or capture log table]**

"To capture this apartment, I didn’t use any expensive LiDAR cameras. I simply used my everyday OnePlus 9R phone.

I locked the camera exposure and recorded raw 4K video across 8 different walking passes:
- I started with a quick overview walk to see how the room lighting looks.
- Next, I did eye-level passes through the foyer and living room.
- Then, I did close-up circles around the kitchen counters, dining table, bedroom, and study desk.
- Finally, I tilted my phone up to catch the ceiling lights, and down to capture the floor tiles.

Overall, I collected over 38 minutes of high-resolution 4K video with plenty of overlap between rooms."

**[Show the 3D model on screen]**

"I processed the data using Gaussian Splatting with Postshot, generating around 3 million splats. I then used a Python script to level the floor so you walk on a flat ground plane, and compressed everything into a clean 68-megabyte file that loads instantly on the web."

---

### 3. Walking & Collision System (1:20 – 2:15)

**[Click inside the 3D viewer and walk with W-A-S-D]**

"Now, let's step inside! 

We spawn right at the front door at natural eye level. You can look around using your mouse and walk around using the W-A-S-D keys, just like a video game."

**[Walk forward into the Living Room]**

"As we walk down the hallway, we enter the main living room. The hallway is completely open and easy to walk through."

**[Walk straight into the sofa to show collision]**

"Now, take a look at what happens when I walk into the sofa or against the walls. 

You don't glitch through the furniture, and you don't get stuck. I built a custom collision sliding system. When you hit an object, it gently slides you along the side, so walking around feels super smooth and natural."

**[Look at the kitchen and dining area]**

"Over here, we have the kitchen and dining area with the fridge and countertops, all protected by accurate collision boundaries."

---

### 4. Blueprint, Search & GPS Navigation (2:15 – 3:15)

**[Press Shift+M to open the 2D Blueprint]**

"Next, if you press **Shift + M**, our 2D Architectural Blueprint opens up.

Here, you can see all six rooms clearly color-coded: the Foyer, Kitchen, Dining, Living Room, Bedroom, and Study. You can zoom in and out, or simply click any room to teleport there right away."

**[Press Escape to close, then press / to open search]**

"Pressing the **forward slash (/)** opens up our smart search bar. 

Let's type **Master Bedroom** and click **Navigate**."

**[Follow the glowing AR ribbon on the floor]**

"Right away, you see this glowing AR ribbon on the floor. 

This is calculated in real time using an A-star pathfinding algorithm. It automatically finds the shortest path while avoiding all tables, sofas, and walls.

Also, look at the top-right corner — we have a real-time GPS minimap that shows your exact position and direction as you walk."

---

### 5. Extra Views & Conclusion (3:15 – 3:50)

**[Press V for Dollhouse view]**

"If you press **V**, you switch to Dollhouse Orbit mode. This gives you a complete top-down view of the entire apartment."

**[Click the switcher button on top to show My Floor]**

"We also have a quick switcher at the top. With one click, you can switch over to our other digital twin — **My Floor** — which has its own full 3-million-splat model and floorplan."

**[Closing statement]**

"Everything you see here is fully deployed, responsive on both desktop and mobile, and open source on GitHub.

Thank you so much to the IIT Bombay Techfest judges for this amazing opportunity! Once again, I am Kaish Sheikh from Team Kaish, Team ID TM-F5DDFC6439C."

---
*(End of video)*
