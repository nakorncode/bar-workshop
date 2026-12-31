namespace Market {
//------------------------------------------------------------------------------
// RARITY: HighRoller builds rare combat units more often.
//
// A unit def may carry two custom params from the rarity tweaks:
//   rarity  integer, 0 to RARITY_MAX   -- a rarer unit is worth more
//   cursed  integer, 0 to CURSED_MAX   -- a cursed unit is worth less
// An absent or empty param reads as 0, and 0 gives factor 1.
//
// The factor multiplies a unit's score only where a unit is picked to be built
// (market/production.as and market/want_unit.as, through rarity/bot/patches.json).
// UnitPPC, factory choice, threat estimates and the economy keep their values.
//------------------------------------------------------------------------------

// EDITABLE SETTINGS. factor = RARITY_BONUS ^ rarity * CURSED_PENALTY ^ cursed.
const float RARITY_BONUS = 1.12f;   // factor per rarity level (1.12 ^ 28 is about 24)
const float CURSED_PENALTY = 0.85f; // factor per cursed level (0.85 ^ 28 is about 0.01)
const int RARITY_MAX = 28;          // clamp for the rarity param
const int CURSED_MAX = 28;          // clamp for the cursed param

// One level param of a def, clamped to 0..maxLevel. A value that is not a number reads as 0.
int RarityLevelOf(int d, const string &in key, int maxLevel)
{
	const string raw = Catalog::Def(d).GetCustomParam(key);
	if (raw == "")
		return 0;
	int v = int(parseInt(raw));
	if (v < 0)
		v = 0;
	if (v > maxLevel)
		v = maxLevel;
	return v;
}

// The factor of one def, cached per def the way WorthModOf caches its value.
array<float> gRarityMod;
float RarityFactorOf(int d)
{
	if (int(gRarityMod.length()) <= Catalog::gDefCount)
		gRarityMod.resize(Catalog::gDefCount + 1);
	if (gRarityMod[d] > 0.f)
		return gRarityMod[d];
	const int r = RarityLevelOf(d, "rarity", RARITY_MAX);
	const int c = RarityLevelOf(d, "cursed", CURSED_MAX);
	gRarityMod[d] = pow(RARITY_BONUS, float(r)) * pow(CURSED_PENALTY, float(c));
	return gRarityMod[d];
}

// Once per match: one log line for each mobile combat unit that has a rarity or cursed param,
// or one summary line when there is none, so a build that did not read the tweaks shows up.
bool gRarityLogged = false;
void RarityLogOnce()
{
	if (gRarityLogged)
		return;
	gRarityLogged = true;
	int found = 0;
	for (int d = 1; d <= Catalog::gDefCount; ++d) {
		if (!Catalog::gMobile[d] || Catalog::gBuilder[d] || (Catalog::gDps[d] <= 0.f))
			continue;
		const int r = RarityLevelOf(d, "rarity", RARITY_MAX);
		const int c = RarityLevelOf(d, "cursed", CURSED_MAX);
		if ((r == 0) && (c == 0))
			continue;
		++found;
		AiLog("[HighRoller] rarity: " + Catalog::Def(d).GetName() + " rarity=" + formatInt(r)
			+ " cursed=" + formatInt(c) + " factor=" + formatFloat(RarityFactorOf(d), "", 0, 4));
	}
	if (found == 0)
		AiLog("[HighRoller] rarity: no combat unit has a rarity or cursed param; the tweaks did not reach the bot");
}

// The factor the pick sites multiply a unit's score by. The first call of a match also writes the log lines.
float RarityPpcMul(int d)
{
	RarityLogOnce();
	return RarityFactorOf(d);
}
}
