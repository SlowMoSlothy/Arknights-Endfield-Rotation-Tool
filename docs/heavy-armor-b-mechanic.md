# Siege File: Heavy Armor B

The planner can replay the stage's stack exchange separately from operator mechanics.
Open **Stage mechanic** beside the enemy picker, select **Siege File: Heavy Armor B**,
choose a starting setup, and select **Apply mechanic**. It works in Slot and Simulation.

## Rules

- Each consumed or absorbed Arts Infliction stack returns one Vulnerability stack and 10 SP.
- Each consumed or absorbed Vulnerability stack returns one Arts Infliction stack of the first Arts element used in the encounter and 10 SP.
- Returned stacks respect the four-stack cap. A capped stack return does not remove the SP refund.
- Generated stacks do not recursively refund themselves. Ordinary operator effects and reactions resolve before the stage returns its stacks.
- Stage refunds are added to operator-owned SP recovery and use the simulation's existing SP cap.
- World Splitter deals Crush damage but does not consume Vulnerability, so it receives no stage refund.

Fresh battle starts without enemy stacks and locks the first element when an Arts
Infliction is actually applied. **Stagger setup** explicitly starts with four
Vulnerability and four Electric Infliction stacks, with Electric already locked.
Custom starting Arts stacks require an explicit element. The mechanic is off by default.

## Mi Fu / Argent Flow / Rossi / Gilberta stagger example

[Open the complete stagger example in RotationForge](https://rotationforge.gg/endfield/#setup=DhwjBgwLAY8VAZEVAdAIAfgDAcwaAZIVAc4IAc8IAZAVAZEVAZIVAAAAAAEEBAM)

The link includes the mechanic and starting stacks and requires planner version 2.15.15 or newer.

This is a skill-order example, not a guarantee that every animation fits within one
Stagger window. All four Ultimates should be available; keep Rossi's mark and critical
buff active and reserve Gilberta's Battle Skill for step 7. If Mi Fu's Combo Skill is
unavailable, use Cloudtrapper instead of step 1.

| Step | Operator | Action |
| --- | --- | --- |
| 1 | Mi Fu | Fists of No Regrets (Combo Skill) |
| 2 | Mi Fu | Trail and Mangle (Battle Skill 2) |
| 3 | Gilberta | Gravity Field (Ultimate) |
| 4 | Rossi | Razorclaw Ambuscade (Ultimate) |
| 5 | Argent Flow | Heavens Sundered (Ultimate) |
| 6 | Mi Fu | World Splitter |
| 7 | Gilberta | Gravity Mode (Battle Skill) |
| 8 | Gilberta | Matrix Displacement (Combo Skill), if available |
| 9 | Mi Fu | Pile of No Mercy (Ultimate) |
| 10 | Mi Fu | Trail and Mangle (Battle Skill 2) |
| 11 | Mi Fu | World Splitter |

Mi Fu's own Combo Skill and Ultimate replace her prepared Battle Skill. Do not cast
either between step 2 and step 6. The other operators' Ultimates preserve that World
Splitter. Wait for actual skill hits and Gilberta's completed channel before proceeding.

The regression fixture returns 40 SP on each four-stack exchange and zero on either
World Splitter. It also counts the Heat stack from Rossi's Ultimate when Flow consumes
it; that additional stack explains why the fixture's total stage recovery is 210 SP.

## Saving and sharing

Mechanic choice, starting stacks, and the fixed/automatic first element are saved in
UI settings and version 14 share codes. Imported settings are applied before Mi Fu's
Battle Skill stages are normalized. Older share codes remain readable and import
with this mechanic disabled. No database migration is required.
