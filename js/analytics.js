/* Pattern & delayed-fatigue analytics engine for Lugn */
(function (global) {
  const S = global.LugnStorage;

  function calcActivitySensoryPoints(entry) {
    const actDef = S.ACTIVITY_TYPES.find((a) => a.id === entry.activityType);
    if (actDef && actDef.isRest) return 0;
    const level = Number(entry.sensory || 0); // 1, 2, 3
    const durMin = Number(entry.duration || 30);
    // Weight: level^1.35 * duration factor (30 min = 1, 60 min = 1.6, 120 min = 2.4, 180 min = 3.0)
    const durFactor = durMin <= 15 ? 0.6 : durMin <= 30 ? 1.0 : durMin <= 60 ? 1.6 : durMin <= 120 ? 2.4 : 3.0;
    const levelWeight = level === 1 ? 1 : level === 2 ? 2.5 : level === 3 ? 4.5 : 0;
    return Math.round(levelWeight * durFactor * 10) / 10;
  }

  function classifyLoad(points) {
    if (points <= 0) return { label: 'Ingen', level: 'low', pct: 0 };
    if (points < 5) return { label: 'Låg', level: 'low', pct: Math.min(33, (points / 15) * 100) };
    if (points < 11) return { label: 'Medel', level: 'med', pct: Math.min(70, (points / 15) * 100) };
    return { label: 'Hög', level: 'high', pct: Math.min(100, (points / 15) * 100) };
  }

  function summarizeDay(entries, dateISO) {
    const dayEntries = entries.filter((e) => e.date === dateISO);
    const sleeps = dayEntries.filter((e) => e.kind === 'sleep');
    const energies = dayEntries.filter((e) => e.kind === 'energy');
    const activities = dayEntries.filter((e) => e.kind === 'activity');

    const latestSleep = sleeps.length ? sleeps[sleeps.length - 1] : null;
    const avgEnergy = energies.length
      ? Math.round((energies.reduce((acc, e) => acc + Number(e.level), 0) / energies.length) * 10) / 10
      : null;
    const minEnergy = energies.length
      ? Math.min(...energies.map((e) => Number(e.level)))
      : null;
    const hasDip = energies.some((e) => e.period === 'dip');

    const sensoryPoints = Math.round(
      activities.reduce((acc, a) => acc + calcActivitySensoryPoints(a), 0) * 10
    ) / 10;

    const restMinutes = activities
      .filter((a) => a.activityType === 'rest')
      .reduce((acc, a) => acc + Number(a.duration || 0), 0);

    const isTiredDay = hasDip || (minEnergy !== null && minEnergy <= 2);

    return {
      date: dateISO,
      entries: dayEntries,
      sleep: latestSleep,
      energies,
      activities,
      avgEnergy,
      minEnergy,
      hasDip,
      isTiredDay,
      sensoryPoints,
      loadInfo: classifyLoad(sensoryPoints),
      restMinutes
    };
  }

  function buildDaySeries(entries, numDays, endDateISO) {
    const series = [];
    for (let i = numDays - 1; i >= 0; i--) {
      const iso = S.addDaysISO(endDateISO, -i);
      series.push(summarizeDay(entries, iso));
    }
    return series;
  }

  function avg(arr) {
    if (!arr.length) return null;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function generateInsights(series) {
    const insights = [];
    const loggedDays = series.filter((d) => d.entries.length > 0);

    if (loggedDays.length < 3) {
      insights.push({
        tone: 'info',
        title: 'Samla några dagars loggar',
        body: 'När du har loggat minst 3–5 dagar börjar appen automatiskt leta efter samband mellan sömn, intryck och fördröjd trötthet.'
      });
      return insights;
    }

    // 1. Delayed effect: Yesterday's sensory load -> Today's energy (Lag +1)
    const afterHighLoad = [];
    const afterLowLoad = [];
    for (let i = 1; i < series.length; i++) {
      const prev = series[i - 1];
      const curr = series[i];
      if (curr.avgEnergy === null) continue;
      if (prev.sensoryPoints >= 10) afterHighLoad.push(curr.avgEnergy);
      else if (prev.entries.length > 0 && prev.sensoryPoints < 5) afterLowLoad.push(curr.avgEnergy);
    }

    if (afterHighLoad.length >= 2 && afterLowLoad.length >= 2) {
      const highAvg = avg(afterHighLoad);
      const lowAvg = avg(afterLowLoad);
      const diff = Math.round((lowAvg - highAvg) * 10) / 10;
      if (diff >= 0.4) {
        insights.push({
          tone: 'danger',
          title: 'Fördröjd trötthet dagen efter mycket intryck',
          body: `Dagen efter hög intrycksbelastning är din energi i snitt ${highAvg.toFixed(1)}/5 jämfört med ${lowAvg.toFixed(1)}/5 efter en lugnare dag (−${diff.toFixed(1)} steg).`
        });
      } else {
        insights.push({
          tone: 'info',
          title: 'Stabil energi dagen efter intryck',
          body: `Hittills syns ingen tydlig energidipp dagen efter intrycksrika dagar (${highAvg.toFixed(1)}/5 mot ${lowAvg.toFixed(1)}/5).`
        });
      }
    }

    // 2. Sleep impact
    const goodSleepEnergy = [];
    const shortSleepEnergy = [];
    series.forEach((d) => {
      if (d.sleep && d.avgEnergy !== null) {
        if (d.sleep.hours >= 7.5 && d.sleep.quality >= 3) goodSleepEnergy.push(d.avgEnergy);
        else if (d.sleep.hours <= 6.5 || d.sleep.quality <= 2) shortSleepEnergy.push(d.avgEnergy);
      }
    });

    if (goodSleepEnergy.length >= 2 && shortSleepEnergy.length >= 2) {
      const gAvg = avg(goodSleepEnergy);
      const sAvg = avg(shortSleepEnergy);
      const diff = Math.round((gAvg - sAvg) * 10) / 10;
      if (diff >= 0.4) {
        insights.push({
          tone: 'sleep',
          title: 'Sömnen gör tydlig skillnad',
          body: `Dagar med ≥ 7,5 tim god sömn ligger din energi på ${gAvg.toFixed(1)}/5 i snitt, jämfört med ${sAvg.toFixed(1)}/5 efter kort eller orolig sömn.`
        });
      }
    }

    // 3. Gym check (specific helpful insight if user logs gym)
    const gymNextDay = [];
    for (let i = 1; i < series.length; i++) {
      const hadGym = series[i - 1].activities.some((a) => a.activityType === 'gym');
      if (hadGym && series[i].avgEnergy !== null) {
        gymNextDay.push(series[i].avgEnergy);
      }
    }
    if (gymNextDay.length >= 2) {
      const gNext = avg(gymNextDay);
      insights.push({
        tone: gNext >= 3.2 ? 'info' : 'warn',
        title: 'Energi dagen efter gym',
        body: `Efter dina ${gymNextDay.length} senaste gympass har energin dagen därpå i snitt varit ${gNext.toFixed(1)}/5.`
      });
    }

    // 4. Rest recovery check
    const restDays = series.filter((d) => d.restMinutes >= 20).length;
    const tiredDays = series.filter((d) => d.isTiredDay).length;
    if (tiredDays > 0) {
      insights.push({
        tone: 'warn',
        title: `${tiredDays} trötthetsdagar senaste ${series.length} dagarna`,
        body: restDays > 0
          ? `Du har loggat skärmfri vila ${restDays} dagar under perioden. Planera gärna in lugnare dagar efter stora intryck.`
          : 'Tips: Prova att logga "Skärmfri vila" när du pausar, så kan appen se hur väl det hjälper din återhämtning.'
      });
    }

    if (!insights.length) {
      insights.push({
        tone: 'info',
        title: 'Fortsätt logga lugnt i din takt',
        body: `Du har ${loggedDays.length} loggade dagar under perioden. Lite mer variation mellan lugna och intensiva dagar gör mönstren tydligare.`
      });
    }

    return insights;
  }

  function analyzeTriggers(series) {
    const counts = {};
    let tiredCount = 0;

    for (let i = 0; i < series.length; i++) {
      if (!series[i].isTiredDay) continue;
      tiredCount++;

      // Collect unique activity types from same day AND previous day (delayed TBE fatigue)
      const typesInWindow = new Set();
      series[i].activities.forEach((a) => {
        if (a.activityType !== 'rest') typesInWindow.add(a.activityType);
      });
      if (i > 0) {
        series[i - 1].activities.forEach((a) => {
          if (a.activityType !== 'rest') typesInWindow.add(a.activityType);
        });
      }

      typesInWindow.forEach((t) => {
        counts[t] = (counts[t] || 0) + 1;
      });
    }

    if (tiredCount === 0) return { tiredCount: 0, items: [] };

    const items = Object.entries(counts)
      .map(([typeId, count]) => {
        const def = S.ACTIVITY_TYPES.find((a) => a.id === typeId) || { label: typeId, emoji: '•' };
        return {
          typeId,
          label: def.label,
          emoji: def.emoji,
          count,
          pct: Math.round((count / tiredCount) * 100)
        };
      })
      .sort((a, b) => b.count - a.count);

    return { tiredCount, items };
  }

  global.LugnAnalytics = {
    calcActivitySensoryPoints,
    classifyLoad,
    summarizeDay,
    buildDaySeries,
    generateInsights,
    analyzeTriggers
  };
})(window);
