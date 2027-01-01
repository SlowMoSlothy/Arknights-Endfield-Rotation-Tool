# Upcoming operator previews

The catalog includes all ten figures shown across the nine official *Ensemble: SIGNAL PRELINK* teaser cards, revealed on November 21, 2026. Warfarin, M3 and Namtch are named; seven figures use compact `Operator 2`–`Operator 8` display labels. Namtch retains the original card 2 preview slug and engagement ID. The remaining unnamed figures retain their canonical `Unrevealed Operator` matching names and stable engagement IDs. Card 3 shows both M3 in front and a second unnamed figure behind her.

Sources:

- [Official operator teaser](https://www.youtube.com/watch?v=5-m2XEedNlU)
- [Official special program](https://www.youtube.com/watch?v=7YZ4VIUwn5c)
- [GRYPHLINE press release](https://www.gamespress.com/en-US/The-Game-Awards-Nominee-Arknights-Endfield-Launches-Meeting-You-in-the)
- [Teaser card image mirrors](https://endsync.vercel.app/versions/2-0/)
- Named identity cross-checks: [Warfarin](https://endfieldtools.dev/characters/warfarin/), [M3](https://endfieldtools.dev/characters/m3/).

`tools/upcoming-operator-previews.js` records each stable preview slug, card, portrait crop and provenance. The original, unedited teaser cards are stored in `endfield/assets/operators/previews/`. Ten separate transparent, AI-assisted head cutouts are stored in `endfield/assets/operators/avatars/previews/`. They are derived from the original teaser cards using the built-in image editor, like Mimino. The shared avatar scale and lower transform origin fill both index and detail frames without floating neck edges. See `docs/upcoming-portrait-prompts.md` for the prompt set. The full card remains available in an expandable section on each detail page.

These are display-only announcements, generated alongside public Supabase operators. They have no database operator IDs, invented rarity/class/element/weapon, placeholder physical skills, simulation actions or planner links. Missing combat details and individual dates remain explicitly unannounced. The cards participate in catalog search and sorting; unknown classifications and rarity have their own filter choices. All profiles use the shared engagement summary in the catalog and unique views plus reversible Like/Dislike buttons on detail pages. Preview engagement uses a stable `preview:{slug}` identity, separate from real operator IDs.

The regular operator build includes previews in the atomic output and sitemap, so scheduled builds retain them. Empty or failed live database reads still abort before replacing output. The initial engagement enablement uses `supabase/upcoming_profile_engagement.sql` (also included in the base engagement schema). The **Enable Upcoming Profile Engagement** workflow applies and verifies it using the existing Supabase Management API secret. It only adds the ten known teaser identities to target validation; hidden or released real profiles supersede their teasers. The verification exercises repeated views and all reaction transitions in a transaction that is rolled back.

When real data becomes available, a matching slug or name supersedes its teaser. A renamed operator can set `raw_data.previewSlug` to its former teaser slug. This also respects hidden real profiles. Review and update the corresponding preview mapping whenever an unnamed figure receives an official name; do not infer identities from appearance or faction symbols.

Validation: source card/crop inventory, unknown-data rendering, released-profile deduplication, structured data, catalog filtering, atomic output and sitemap integration; desktop/mobile visual review.

## Version 2.0 early gameplay (December 22, 2026)

KyoStinV's [work-in-progress preview](https://www.youtube.com/watch?v=9ljXw-42OzA) identifies Namtch at 6:13 and Warfarin at 7:15 in the creator's chapter list. Each existing profile now links its chapter and separately attributes community interpretations, including reported class, element and weapon; these are not verified final data. Skill names, rarity, rank values, costs, trigger logic and BATK timing are not promoted to confirmed fields. Keep these notes display-only and revisit them against the final game data. Other preview entries, engagement IDs and URLs are unchanged.

## Official name confirmation, December 29, 2026

Namtch is officially named in the [GRYPHLINE Version 2.0 press release](https://www.gamespress.com/en-US/Arknights-Endfield-Version-20-Takes-Players-Aboard-the-Iconic-Rhodes-I), published December 29, 2026, and the [official English operator catalog](https://endfield.gryphline.com/en-us/operator). The [GRYPH FRONTIER announcement](https://prtimes.jp/main/html/rd/p/000000051.000126152.html), published the same day, includes her named profile and recruitment artwork as ナンチー. This confirms the golden-haired operator with a yellow hat from SIGNAL PRELINK card 2, formerly displayed as Operator 1.

Checked January 1, 2027. The existing Namtch profile uses `/endfield/operators/signal-prelink-02/`, engagement identity `preview:signal-prelink-02`, and its original teaser portrait. The catalog, profile, search and SEO already use Namtch. The December 29 official skill previews supersede the earlier community interpretations above.

The seven remaining placeholders are Operator 2 through Operator 8. Their names and the identity of the figure behind M3 still need an official name with an unambiguous portrait match.
