// Display-only announcements from the 2026-12-29 official special program.
// No pre-release skill rows, numeric rank tables or planner entries are created.
// Skill icon crops are from the official stream frames reproduced in the two recaps.
export const V2_GUIDE = 'https://endfield.gryphline.com/version_briefing/latest?source_from=official';
export const V2_PROGRAM = 'https://www.youtube.com/watch?v=-VuvS4nX5qs';
export const V2_FRAME_SOURCES = [
  'https://endfieldtools.dev/news/arknights-endfield-2-0-livestream-recap/',
  'https://endfieldhub.org/blog/arknights-endfield-2-0-recap-release-date-banners-free-rewards'
];

export const announcedV2Operators = {
  warfarin: {
    star: 6, operator_class: 'Striker', element_type: 'Heat', weapon_type: 'Sword',
    release: 'January 7, 2027 · after the Version 2.0 update',
    banner: 'Blood of Rhodes Island',
    summary: 'Leader of the Rhodes Island branch on Talos-II. Warfarin is a Heat damage dealer who converts Congealed Blood into powerful attacks and trades HP for offensive buffs.',
    skills: [
      { type: 'Basic Attack', name: 'Fluid Vivisection', description: 'Up to five Heat DMG attack sequences. Performing a Finisher on an enemy delivers a stronger Heat hit and restores SP.' },
      { type: 'Battle Skill', name: 'Targeted Dissociation', icon: 'bs', description: 'Deals area Heat DMG while accumulating Congealed Blood. With a full gauge (six stacks in the demonstration), it changes to Hematic Bloom, a stronger area attack that spends the gauge, supplies Ultimate Energy and activates her enhanced state.' },
      { type: 'Combo Skill', name: 'Pursuit of Passion', icon: 'cs', description: 'Available against an enemy with Combustion or at least two Heat Infliction stacks. Deals Heat DMG and converts the affected enemies’ Combustion and Heat Infliction into Congealed Blood; the amount depends on what was consumed.' },
      { type: 'Ultimate', name: 'Spontaneous Origo-Manifest', icon: 'ult', description: 'Creates a projection of the Originium Woods, hits nearby enemies with Heat DMG and applies Combustion. Warfarin takes control and gains enhanced basic attacks and the Battle Skill Origo-Arc. A Final Strike or Finisher unlocks Origo-Arc; after three casts, the Ultimate becomes Edict of Return, a powerful area slash.' },
      { type: 'Talent', name: 'Crimson Rupture', description: 'Hematic Bloom or her Ultimate activates Volatility, which drains HP down to a limit while granting Heat Amp and Ultimate Gain Efficiency. Triggering it again during Volatility upgrades it to Hematic Volatility, increasing the benefits.' },
      { type: 'Talent', name: 'Trauma Denial', description: 'Lethal damage or multiple Heat Infliction stacks can trigger healing and a strong persistent shield. Consuming her own Heat Infliction strengthens the recovery and protection; the shield prevents further Heat Infliction while active.' }
    ]
  },
  'signal-prelink-02': {
    star: 6, operator_class: 'Vanguard', element_type: 'Electric', weapon_type: 'Handcannon',
    release: 'January 28, 2027 · 12:00 server time (18:00 CET, Europe)',
    banner: 'Sing the Goldtassels',
    summary: 'A researcher of Foundation ruins and Reciter of the Golden Branch Tribe. Namtch supports the team with accelerated Final Strikes, Electric Infliction and SP recovery.',
    skills: [
      { type: 'Basic Attack', name: 'Linked Starband', description: 'Up to five Electric DMG attack sequences. A Finisher deals a stronger Electric hit and restores SP.' },
      { type: 'Battle Skill', name: 'Gold Sparkleflint', icon: 'bs', description: 'Grants Hard Grit to the controlled operator so their next basic attack becomes a Final Strike. The preview specifies 16 Stagger, 16 SP restored and one extra Electric Infliction stack. The ability has a cooldown; its final duration is not published.' },
      { type: 'Combo Skill', name: 'Burst of Sand', icon: 'cs', description: 'Triggers when another effect consumes an enemy’s Electrification or Combustion. Restores SP and reapplies that reaction to the enemy at Level 1.' },
      { type: 'Ultimate', name: 'Light of Goldtassel', icon: 'ult', description: 'Fires seven consecutive Tassel-Primed Bullets, damaging the enemy and replenishing team SP.' },
      { type: 'Talent', name: 'Richly Crowned Goldtassel', description: 'The Final Strike produced by Hard Grit has increased resistance to interruption and restores HP to the controlled operator.' }
    ]
  }
};
