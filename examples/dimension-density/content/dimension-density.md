---
title: How much fits in a square of screen?
description: A 10 × 10 × 10 cube of cells projects into about the same area as a 10 × 10 grid. Here we measure what that buys, what it costs, and what a fourth axis adds.
tags:
  - visualization
  - dimensionality
thumbnail: media/thumbs/dimension-density.png
---

A 10 × 10 grid drawn on a screen shows 100 cells. Stack ten of those grids one behind another and we have a 10 × 10 × 10 cube with 1,000 cells. Seen face-on, the cube covers exactly the same pixels as the single grid, because the other 900 cells sit directly behind the front 100. Turn the cube and they come out from behind.

:::figure{id=grid-and-cube}
### A grid and a cube at the same scale
The orange cells are the same 100 in both drawings, and the dashed square is the grid's outline. The count under the cube is measured as it turns (see the note on measuring below). Drag the cube, or use the arrow keys when it has focus.
:::

The outline grows as the cube turns, but not by much. At its widest angle a cube's outline is still under twice the area of one face (√3 ≈ 1.73 times, and 1.69 times at the :term[three-quarter view]{to=grid-and-cube} here). So ten times the cells cost less than twice the screen.

The catch is the other number under the cube: at that angle only 271 of the 1,000 cells show. Those are the three faces turned toward us (minus the edges they share), while the other 729 stay hidden behind them.

The hunch I want to explore is that this is a better trade than it looks. Turning an object in front of us, or moving through a space, is something our visual system does all day without effort. If we accept that not every cell shows at once, a 3D arrangement might keep far more of them within reach of a small movement than a flat grid can. What follows puts numbers on that trade.

Every count in this article is measured the same way. Each count comes from rendering the lattice into a fixed 320 px square (giving each cell in a 10 × 10 × 10 cube a 32 px slot):

1. Give every cell its own unique colour and draw the scene so nearer cells cover anything directly behind them.
2. Count how many pixels of each cell's colour remain visible.
3. Mark a cell as showing when at least 16 of its pixels survive, a 4 × 4 patch big enough to tell its colour. The reference size does not change with the width of your screen, so the numbers in the text are the numbers under the figures.

:::figure{id=measure-rule}
### One cell's slot, and what is left of it
Each square is a 32 px slot, drawn three times life size with the actual size underneath. Blue is the cell and orange is whatever nearer cells cover. The cell shows when at least 16 px of blue are left.
:::

## Making the marks smaller

A cell does not have to fill its slot. If each one is drawn as a smaller cube there are gaps between them, and cells deeper in the lattice show through the gaps.

:::figure{id=mark-size}
### Cells showing at one view, against the size of the mark
The cube is coloured by layer, orange in front and bluer toward the back. The curve is measured for the view the cube is in; drag the cube and it is measured again.
:::

At the three-quarter view, :term[touching marks]{to=mark-size.touching} show only the 271 surface cells. Shrink each mark to :term[half its slot width (16 px)]{to=mark-size.half} and 664 cells peek through. At :term[a quarter width (8 px)]{to=mark-size.quarter}, all 1,000 cells show at once as small dots.

:term[Face-on]{to=mark-size.face-on}, shrinking the marks does not help at all: the columns line up straight behind each other, so only the front 100 show at any size. Somewhere between those two views the count swings by a factor of ten, so the view matters as much as the mark.

With 8 px marks, the cube puts all 1,000 cells on screen at once in less than twice the grid's area. A flat grid can match that trick, though: shrink its cells to fit a 32 × 32 grid and roughly 1,000 cells fit inside the original square. At one instant a 3D arrangement cannot show more cells per pixel than a flat one, since both are spending the same pixels. The cube keeps the option to draw the marks large and let movement take care of the rest.

## Turning the cube

Here the cube makes one full tumble, a turn about the vertical axis while it rocks up and down, so that all six faces come past. On the right the same 1,000 cells are laid out flat as ten layers, and a cell lights up once it has shown.

:::figure{id=tumble}
### Cells that show at some point during one tumble
Layer 1 is the orange layer that faces us at the start. Try the three mark sizes; the 28 px marks are the ones in the first figure.
:::

With touching marks, the tumble only ever shows the 488 cells on the outside. The inner 8 × 8 × 8 core (512 cells) stays sealed away no matter how far you turn it.

Even a narrow gap changes that. With the 28 px marks from the first figure, openings appear as the cube turns and all 1,000 cells have shown before the tumble finishes. Shrink the marks further to 19 px, and nearly the entire cube appears within an eighth of a turn.

The scoreboard on the right is the flat alternative. Ten layers side by side hide nothing, and they need ten grids of screen, or cells with a tenth of the area. The tumble gets the same coverage and pays for it with a few seconds of movement.

The argument that this is a good trade is perceptual, and earlier HCI studies have measured parts of it. A turn is one continuous motion where every frame stays a coherent picture. Our visual system even recovers depth from that motion alone, the same way the flat shadow of a turning wire frame suddenly looks solid (the kinetic depth effect). When Colin Ware and Glenn Franck tested 3D node-link graphs against flat 2D ones, motion cues alone let readers trace graphs 2.2 times as large accurately, outperforming stereo alone (1.6 times) and reaching 3 times when motion and stereo worked together (Ware & Franck, 1996). We seem to keep track of where things are across a turn without counting, whereas paging through ten separate grids offers none of that continuity.

## Rocking gently instead of tumbling

A full tumble flips the cube over so the back comes to the front, which can cost you your bearings. A smaller alternative is micro-parallax: rocking the view gently back and forth, the way shifting your head in front of a window lets you peek behind a frame without ever losing which side is front.

:::figure{id=wiggle}
### Cells uncovered by a gentle rock around the three-quarter view
The cube traces a small figure-8 sway without turning over. Switch mark sizes or adjust the sway angle; the scoreboard counts every cell that has shown at least 16 px.
:::

The catch is that a small sway needs room between the marks to work. With touching marks or the narrow 28 px gaps of the first figure, rocking ±20° reveals nothing past the 271 surface cells. Shrink the marks to half width (16 px), and the same gentle ±20° sway jumps visibility from 664 cells to 947 without ever flipping the cube around.

That echoes a broader finding from large-display and spatial-navigation studies: small physical or head-coupled motions carry far lower cognitive overhead than virtual spinning or flying, because your sense of up, down, and front stays anchored (Ball, North & Bowman, 2007; Ware & Franck, 1996).

## Opening the shell

If the surface is all that shows, we can put the cells on the surface and take one side off. Here are five 10 × 10 walls, 500 tiles, seen through the missing sixth.

:::figure{id=room}
### Five walls laid flat, folded into a room, and seen from the doorway
The orange wall is the 10 × 10 grid again. The frame stays the same size throughout, and the view is always pulled back just far enough to fit everything, until the second slider walks it forward.
:::

Compare how the same 500 tiles share the frame as the walls fold up and you step inside:

- **Laid flat**, the five walls form a cross three grids wide, so every tile shrinks to about a ninth of its full area to fit.
- **Folded into a room** from ten cells back, all 500 tiles still show without overlap, but perspective shifts the budget: the back wall roughly doubles in area per tile, the nearest side tiles grow larger still, and the far corners squeeze down.
- **Stepping forward** slides the side walls out of the frame so the back wall can grow. Halfway in, 300 tiles remain; at the doorway, the back wall fills the frame as a full-size 10 × 10 grid.

The room does not add pixels either; it changes which cells get them. One picture holds a region in full detail with its surroundings compressed toward the edges, and a step forward or back changes the split. That is the same focus-and-context idea behind Xerox PARC's Perspective Wall, which folded a wide flat timeline onto angled side wings (Mackinlay, Robertson & Card, 1991). Later VR studies of small multiples found a similar pattern: once you have many panels, an open semi-circular shell around the viewer beats a full 360° enclosure, which tends to disorient people (Liu et al., 2020). Nothing has to be turned to see all of the shell, which makes it the cheapest 3D arrangement to read.

## Flying in

Small marks let us see every cell from outside, but only as dots. Inside the lattice, perspective enlarges whatever is near us. In this figure, a cell gets its three-coordinate label once it grows to at least a 24 × 24 pixel patch (576 px).

:::figure{id=fly}
### One pass through the lattice
Marks are about 10 px in 32 px slots. On the scoreboard a cell is faint once it has shown as a dot and solid once it has been close enough to label. Move the slider to fly by hand, and drag the view to look around.
:::

From outside the lattice, over 600 cells show as dots, yet none is large enough to label. Flying through the middle only brings at most 33 cells into label range at any instant, yet one weaving pass labels 291 of the 1,000 while passing every other cell as a dot. The labelled cells on the scoreboard trace the path. Reading in flight happens in a small region around us, and which cells get read depends on where we choose to go.

## Peeling the cube with a cutting plane

Shrinking marks, tumbling, folding into a room, and flying inside are only part of the 3D occlusion toolkit. In their taxonomy of 50 occlusion techniques, Niklas Elmqvist and Philippas Tsigas group the space into five families: tour planners, multiple viewports, projection distorters, virtual X-ray transparency, and volumetric probes that carve open the volume (Elmqvist & Tsigas, 2008).

Sweeping a cutting plane through a cube of full-size marks is the simplest volumetric probe. Instead of shrinking cells to dots or flying inside blind, it peels layers off one by one while keeping the rest of the cube behind the cut as spatial context.

:::figure{id=cutaway}
### Peeling the cube layer by layer at full mark size
Marks stay at 28 px throughout. On the scoreboard a cell turns faint once it has shown as a dot (16 px) and solid once it has reached label size (576 px). Drag to turn the sliced cube, or switch which face you peel from.
:::

Measured by the same 320 px rule, peeling is the only 3D view here that brings all 1,000 cells to full label size (at least 576 px each). Up to 109 cells hit label size at once, and cells on an exposed interior face average over 800 px, roughly the size of the flat grid's tiles. Compared to flying (291 cells labelled) or tumbling a 10 × 10 × 10 cube (360 cells at label size), a cutting plane trades continuous parallax for clean, distortion-free reading inside a cube's footprint.

## How dense can the cube get?

Now keep the cube 320 px across and put more cells in it, from 4 per side to 32. For each size the chart takes the best mark size it can find, at one three-quarter view and over one tumble.

The chart can ask for three sizes of patch before a cell counts. At actual size they are a 16 px dot :inline-viz{kind=patch side=4}, a 100 px glyph :inline-viz{kind=patch side=10} and a 576 px label :inline-viz{kind=patch side=24 label=372}.

:::figure{id=scaling}
### Cells shown as the cube gets denser
Both axes are logarithmic. Every point was measured by rendering that cube, with up to twelve mark sizes tried for each and the best one kept. The dashed line is the number of cells that would fit in the cube's outline if they tiled it with nothing wasted.
:::

When a cell only needs a 16 px dot, a still view can show every cell in the cube up to 12 per side (1,728 cells). Add more cells beyond that and the count hits a ceiling around 4,000.

That ceiling is a little over a third of what a flat picture could hold in the same outline: packed edge to edge, the cube's outline has room for 10,791 dots.

One tumble does better than a still picture can. It shows every cell up to 20 per side (8,000 cells), and 16,960 cells at 32 per side. That is more than the outline has room for at any one moment, and it is the only curve that crosses the dashed line.

Ask for more pixels per cell and capacity drops fast. Switching the chart from dots to glyphs or labels shows how steeply the peaks fall:

| what a cell needs | best still view | best tumble |
| --- | ---: | ---: |
| 16 px (4 × 4 dot) | 4,111 | 16,960 |
| 100 px (10 × 10 glyph) | 1,141 | 2,312 |
| 576 px (24 × 24 label) | 169 | 528 |

The other thing a dimension changes is distance. The same number of cells is fewer steps across in a higher dimension, each cell touches more neighbours, and there are more ways to turn the whole thing.

| arrangement | cells per side to hold a million cells | neighbours touching each cell | planes it can turn in |
| --- | ---: | ---: | ---: |
| line | 1,000,000 | 2 | 0 |
| square | 1,000 | 8 | 1 |
| cube | 100 | 26 | 3 |
| four dimensions | 32 | 80 | 6 |
| five dimensions | 16 | 242 | 10 |

Moving from a square to a cube cuts the distance across a million cells by ten (from 1,000 steps to 100), while adding a fourth dimension only cuts it by three again (to 32). At the same time it doubles the independent ways to turn, from the three we know intuitively in 3D to six.

## Adding a fourth axis

Stack ten cubes along a fourth axis and we have 10,000 cells. The same thing happens as before. Looking straight along the new axis, the ten cubes land on top of each other and the stack looks like one cube. Turn it in a plane that includes the fourth axis and the hidden cells spread out sideways.

:::figure{id=tesseract}
### 10,000 cells, turning a quarter turn at a time into the fourth axis
Each dot is a cell, coloured by its position along the fourth axis. The projection drops the fourth coordinate, and the result is drawn like any 3D cloud of dots. The grey lines are the edges of the box that holds the cells. Orange marks the 302 cells of a ball placed inside the lattice, as something to look for. Drag to turn it in ordinary 3D. The curve is the count at every angle of the turn, measured again whenever the size, the dots or the 3D view change.
:::

With the default 19 px dots, turning into the fourth axis briefly spreads the stacked layers apart: visibility climbs from 910 cells at 0° to roughly 3,000 near 20°, then drops back around 1,000 at 45° as the rows line up again along diagonals. Even across the whole quarter turn, fewer than half the 10,000 cells ever show (4,492), and shrinking the dots all the way to 6 px still leaves most of the lattice hidden at any one moment.

The orange ball buried inside fares even worse. At 19 px, none of its 302 cells shows at any point in the turn; shrink the dots to 6 px and only 181 ever peek through.

Part of this is the pixel budget. A 320 × 320 square only has about 10 px to give each of 10,000 cells even with zero overlap, which is already below the 16 px a cell needs to show. The step from the grid to the cube cost a factor of ten in pixels per cell and left room to spare, and this one costs another factor of ten and there is none left. Try 4 or 6 cells per side to see the structure with enough pixels to go round.

The other part is the turning. In the cube, the cells that hide each other are in front of one another, and a turn of the head sorts them out. Here two cells can land on the same spot in the 3D picture while being far apart along the fourth axis, and the rotation that separates them is not one we have much practice with. Virtual reality studies suggest humans are not strictly locked to 3D: with brief exposure, people can make above-chance length and angle judgments in 4D using visual imagery, though those mental images remain fragile and short-lived (Ambinder et al., 2009).

The shell does not carry over either. The surface of a cube is six flat squares, and a flat picture can show a flat surface without overlap, which is what the room did. The surface of a four-dimensional box is eight cubes (5,904 of the 10,000 cells, more than half the whole lattice), and each of those cubes has an inside of its own. A screen is two-dimensional, like a retina. Three dimensions is just one step beyond a flat picture, so motion can supply the missing axis; four dimensions asks motion to cover two.

## Other places to put a fourth axis

If projecting the fourth axis costs too much, we can give it to something else. One option is time: show one cube at a time and scrub through the ten. Another is screen area: lay the ten cubes out in a row. A third is to give up on depth altogether and lay all four axes flat, as a 10 × 10 arrangement of 10 × 10 grids.

:::figure{id=fourth-axis}
### The same 10,000 cells, sliced, prosected, and laid flat
The orange cells are the same ball as in the figure above. Use the slab control to widen a single slice into a multi-slice prosection, or switch to the flat grid of grids. The cube can be dragged; the row underneath turns with it.
:::

Sliced one layer at a time, the ball is easy to find. It first appears in slice 2 as a small cluster of 8 cells, swells to 88 cells across the middle slices, and disappears after slice 7, just as a sphere should when a plane cuts through it. Each slice is an ordinary cube that we can turn or fly into, so everything from the earlier sections still applies, ten times over. The row of ten shows the whole ball at once at a tenth of the width.

Between pure slicing and full 4D projection sits a middle ground that George Furnas and Andreas Buja called a **prosection**: take a thickened slab along the extra axis and project only the cells inside that slab (Furnas & Buja, 1994). Pure projections catch low-dimensional structure like lines and clusters anywhere in the space, while thin sections catch boundaries and hollow interiors. Try widening the slab control above from 1 slice to 3 slices (232 of the ball's 302 cells stay visible together without drowning in all 10,000) and then to all 10, where clutter returns.

A fourth way to spend depth is to avoid resting in 3D at all. **ScatterDice** keeps every resting view as a crisp 2D scatterplot and uses a brief 3D cube roll only to animate from one pair of axes to the next, borrowing kinetic depth to preserve which dots went where without paying 3D's static occlusion tax (Elmqvist, Dragicevic & Fekete, 2008).

The grid of grids hides nothing and needs no movement at all. Its cost is size and adjacency. At this figure's full width each cell is under 6 px wide, and on a phone about 3 px. Two cells that touch along the third or fourth axis are drawn a whole block apart, so the ball arrives as a patch of separate discs that we have to reassemble in our heads.

## What this does and does not show

At one instant, pixels are the limit, and a cube does not show more cells than a flat picture of the same area could. In these measurements its best still view used about a third of the budget. With movement it does show more than one screenful, and it keeps a million cells a hundred steps across where a flat map needs a thousand. The fourth axis did not repeat that gain. Projected, it ran out of pixels and out of rotations we can follow, and it worked better as a slider on top of a cube.

Three assumptions here set the boundaries of these measurements:

- **Perceptual cost.** Whether a smooth turn beats paging or small multiples depends heavily on the task and the display. On flat desktop monitors, empirical studies often find that interactive 3D scatterplots rarely beat well-chosen 2D projections for cluster inspection (Sedlmair, Munzner & Tory, 2013) and static 3D layouts do not improve spatial memory (Cockburn & McKenzie, 2002). In head-tracked stereoscopic VR, where motion couples directly to your head and body, 3D cluster identification can pull ahead of desktop 2D views (Kraus et al., 2020).
- **Full occupancy.** Every slot here holds a cell. Real data, such as an embedding map, leaves lots of empty space, and empty slots hide nothing. Measured in the same 320 px cube with 28 px marks at the three-quarter view, emptying three quarters of the slots raises still visibility from 27% (271 of 1,000) to 80% (199 of 250), and at 10% occupancy nearly every cell shows without moving (96 of 100).
- **Simple marks.** Each cell here is a coloured block. Text and images need far more pixels, and the label threshold in the scaling chart suggests that shifts the balance sharply toward flat layouts or cutaway slices.

## Trying the perceptual trade-offs yourself

Empirical papers split "perceptual cost" into distinct tasks, and three short self-tests let you feel why 2D and 3D swap winners. None of the times or scores below leave your browser; a handful of trials from one person is a way to feel the mechanism, not a formal study.

### 1. Visual search: paging versus turning

First, finding a single target you can recognise on sight. One cell in 1,000 is orange, and the job is to find and click it. Half of the trials hide it in ten flat layers that you page through, and the other half in a cube with gaps that you turn. The targets are the same in both halves, in a different order.

:::figure{id=find-cell}
### Finding one cell by paging and by turning
The times are your own and are not stored anywhere. Marks are half the width of their slots in both views, and each trial starts from the front layer or the three-quarter view. A dozen trials from one person is a way to feel the difference, not a measurement of it.
:::

Here the cube has a real head start: with half-width gaps about two thirds of its cells already show before any turning, while a single page shows a tenth of them.

### 2. Visual comparison: side by side versus across a turn

Search only asks you to spot one thing. Comparison asks you to hold one pattern in mind while checking another. Matthew Plumlee and Colin Ware compared zooming interfaces against simultaneous multi-window views and found that visual working memory holds very little during active comparison: when you have to navigate away from one item to inspect another, error rates rise sharply compared to flicking your eyes between two side-by-side views (Plumlee & Ware, 2006).

In the test below, one 10 × 10 face has 1 more marked cell than the other (orange versus teal). Half the trials show both faces side by side; the other half put them on opposite sides of a solid cube so you have to turn the cube to compare them.

:::figure{id=compare-cells}
### Comparing two faces side by side and across a turning cube
Count or estimate which colour has 1 more marked cell. Drag the cube or press Flip 180° to check the back face.
:::

### 3. Shape understanding versus reading depth

A third split comes from Mark St. John and colleagues, who tested 2D plan views against 3D perspective views across two families of tasks (St. John et al., 2001). Three-dimensional views helped people recognise overall 3D shapes because all three axes stayed visually integrated, while 2D views won on judging exact relative positions, where perspective and overlap get in the way.

This final test mixes both tasks across a turning 3D cube and ten numbered flat slices: half the trials ask you to identify a hidden 3D shape (a hollow ring, a diagonal rod, or two separate balls), and half ask which of two cells sits deeper in the lattice.

:::figure{id=shape-vs-position}
### Recognising 3D shape versus judging exact depth
In the cube view, layer 1 (the front face) is outlined in orange. Compare the top two rows (shape) against the bottom two (depth) to see whether your times cross over between views.
:::

Putting all three tests beside the pixel counts gives a sharper answer than "2D or 3D". Flat layouts win when you need exact coordinates, readable labels, or side-by-side comparison without taxing visual working memory. Three dimensions earns its keep when the structure itself is volumetric, when the space is sparse enough to see through, or when small continuous motions (gentle rocking, cutting planes, or brief transitions between flat views) uncover hidden neighbours without breaking your bearings.

## References

- Ambinder, M. S., Wang, R. F., Crowell, J. A., Francis, G. K., & Brinkmann, P. (2009). Human four-dimensional spatial intuition in virtual reality. *Psychonomic Bulletin & Review*, 16(5), 818–823.
- Ball, R., North, C., & Bowman, D. A. (2007). Move to improve: Promoting physical navigation to increase user performance with large displays. *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI '07)*, 191–200.
- Cockburn, A., & McKenzie, B. (2002). Evaluating the effectiveness of spatial memory in 2D and 3D physical and virtual environments. *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI '02)*, 203–210.
- Elmqvist, N., Dragicevic, P., & Fekete, J.-D. (2008). Rolling the dice: Multidimensional visual exploration using scatterplot matrix navigation. *IEEE Transactions on Visualization and Computer Graphics*, 14(6), 1141–1148.
- Elmqvist, N., & Tsigas, P. (2008). A taxonomy of 3D occlusion management for visualization. *IEEE Transactions on Visualization and Computer Graphics*, 14(5), 1095–1109.
- Furnas, G. W., & Buja, A. (1994). Prosection views: Dimensional inference through sections and projections. *Journal of Computational and Graphical Statistics*, 3(4), 323–353.
- Kraus, M., Weiler, N., Oelke, D., Kehrer, J., Keim, D. A., & Fuchs, J. (2020). The impact of immersion on cluster identification tasks. *IEEE Transactions on Visualization and Computer Graphics*, 26(1), 525–535.
- Liu, J., Prouzeau, A., Ens, B., & Dwyer, T. (2020). Design and evaluation of interactive small multiples data visualisation in immersive spaces. *IEEE Conference on Virtual Reality and 3D User Interfaces (VR)*, 588–597.
- Mackinlay, J. D., Robertson, G. G., & Card, S. K. (1991). The Perspective Wall: Detail and context smoothly integrated. *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI '91)*, 173–179.
- Plumlee, M. D., & Ware, C. (2006). Zooming versus multiple window interfaces: Cognitive costs of visual comparisons. *ACM Transactions on Computer-Human Interaction (TOCHI)*, 13(2), 179–209.
- Sedlmair, M., Munzner, T., & Tory, M. (2013). Empirical guidance on scatterplot and dimension reduction technique choices. *IEEE Transactions on Visualization and Computer Graphics*, 19(12), 2634–2643.
- St. John, M., Cowen, M. B., Smallman, H. S., & Oonk, H. M. (2001). The use of 2D and 3D displays for shape-understanding versus relative-position tasks. *Human Factors*, 43(1), 79–98.
- Ware, C., & Franck, G. (1996). Evaluating stereo and motion cues for visualizing information nets in three dimensions. *ACM Transactions on Graphics (TOG)*, 15(2), 121–140.
