# LED48 physical design

[Explore the die](https://zhongbo1127.github.io/led48/#layout) · [Verification notes](https://zhongbo1127.github.io/led48/report.html#physical) · [Review GDS](assets/gds/led48-review.gds) · [Stream hashes](data/layout.json)

The site covers a 48-channel, 60 mA mixed-signal LED driver. Select an output or any of 54 routed blocks. Drag to orbit, pinch or scroll to zoom and toggle the three layer groups. Test the ideal PWM model separately.

The 3.35 × 2.10 mm analog integration retains earlier placements and a digital reservation. Full-chip LVS is open. All 54 newer standalone masters passed their respective LVS comparisons. The GDSII download provides placement and coarse occupancy maps for review. It omits foundry device and vendor cell geometry.

GitHub Pages serves the repository root on main. Historical D5R views and D6 circuit estimates remain labeled separately.
