/* Local-first storage for Lugn (IndexedDB with localStorage mirror/fallback) */
(function (global) {
  const STORAGE_KEY = 'lugn_tbe_data_v1';
  const THEME_KEY = 'lugn_tbe_theme_v2';
  const DB_NAME = 'lugn_tbe_db';
  const STORE_NAME = 'state';

  const ACTIVITY_TYPES = [
    { id: 'gym', label: 'Gym', emoji: '🏋️', defaultSensory: 2, defaultPhysical: 3, isRest: false },
    { id: 'social', label: 'Socialt', emoji: '👥', defaultSensory: 3, defaultPhysical: 1, isRest: false },
    { id: 'work', label: 'Arbete', emoji: '💼', defaultSensory: 2, defaultPhysical: 1, isRest: false },
    { id: 'screen', label: 'Skärm', emoji: '📱', defaultSensory: 2, defaultPhysical: 1, isRest: false },
    { id: 'tv', label: 'TV', emoji: '📺', defaultSensory: 2, defaultPhysical: 1, isRest: false },
    { id: 'noisy', label: 'Bullrig miljö / Affär', emoji: '🛒', defaultSensory: 3, defaultPhysical: 2, isRest: false },
    { id: 'travel', label: 'Bilkörning / Resa', emoji: '🚗', defaultSensory: 2, defaultPhysical: 1, isRest: false },
    { id: 'walk', label: 'Promenad / Natur', emoji: '🌲', defaultSensory: 1, defaultPhysical: 2, isRest: false },
    { id: 'calm', label: 'Lugn aktivitet', emoji: '📖', defaultSensory: 1, defaultPhysical: 1, isRest: false },
    { id: 'rest', label: 'Skärmfri vila', emoji: '🛋️', defaultSensory: 0, defaultPhysical: 0, isRest: true }
  ];

  const SYMPTOMS = [
    'Hjärndimma',
    'Ljudkänslig',
    'Ljuskänslig',
    'Huvudvärk',
    'Svårt att fokusera',
    'Tung i kroppen',
    'Behöver ligga ner'
  ];

  function createEmptyData() {
    return {
      version: 1,
      entries: [] // { id, kind: 'activity'|'energy'|'sleep', date: 'YYYY-MM-DD', time: 'HH:MM', ... }
    };
  }

  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function readFromIDB() {
    try {
      const db = await openIDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get('root');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function writeToIDB(data) {
    try {
      const db = await openIDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(data, 'root');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      // Fallback handled by localStorage
    }
  }

  async function loadData() {
    let data = await readFromIDB();
    if (!data) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) data = JSON.parse(raw);
      } catch (_) {}
    }
    if (!data || !Array.isArray(data.entries)) {
      data = createEmptyData();
    }
    return data;
  }

  async function saveData(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (_) {}
    await writeToIDB(data);
  }

  function getTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || 'light';
    } catch (_) {
      return 'light';
    }
  }

  function setTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDaysISO(iso, delta) {
    const dt = parseDateISO(iso);
    dt.setDate(dt.getDate() + delta);
    return formatDateISO(dt);
  }

  function currentTimeHHMM() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function makeId() {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function generateDemoData() {
    const today = new Date();
    const entries = [];
    const scenarios = [
      { sleep: 7.5, sq: 4, rested: 'yes', energy: [4, 4], acts: [{ t: 'walk', s: 1, p: 2, d: 30 }, { t: 'calm', s: 1, p: 1, d: 60 }] },
      { sleep: 7.0, sq: 3, rested: 'partly', energy: [4, 3], acts: [{ t: 'work', s: 2, p: 1, d: 120 }, { t: 'gym', s: 2, p: 3, d: 60 }] },
      { sleep: 6.5, sq: 3, rested: 'partly', energy: [3, 2], dip: true, syms: ['Tung i kroppen', 'Hjärndimma'], acts: [{ t: 'noisy', s: 3, p: 2, d: 60 }, { t: 'social', s: 3, p: 1, d: 120 }] },
      { sleep: 6.0, sq: 2, rested: 'no', energy: [2, 2], dip: true, syms: ['Hjärndimma', 'Ljudkänslig'], acts: [{ t: 'rest', s: 0, p: 0, d: 60 }, { t: 'calm', s: 1, p: 1, d: 30 }] },
      { sleep: 8.0, sq: 4, rested: 'yes', energy: [3, 4], acts: [{ t: 'walk', s: 1, p: 2, d: 30 }, { t: 'rest', s: 0, p: 0, d: 30 }] },
      { sleep: 7.5, sq: 4, rested: 'yes', energy: [4, 4], acts: [{ t: 'gym', s: 1, p: 3, d: 60, note: 'Lugn tid på gymmet' }, { t: 'calm', s: 1, p: 1, d: 60 }] },
      { sleep: 7.5, sq: 4, rested: 'yes', energy: [4, 3], acts: [{ t: 'tv', s: 2, p: 1, d: 120 }, { t: 'travel', s: 2, p: 1, d: 60 }] },
      { sleep: 6.5, sq: 3, rested: 'partly', energy: [3, 3], acts: [{ t: 'social', s: 3, p: 1, d: 120, note: 'Middag med vänner' }, { t: 'noisy', s: 3, p: 1, d: 30 }] },
      { sleep: 6.0, sq: 2, rested: 'no', energy: [2, 1], dip: true, syms: ['Hjärndimma', 'Ljudkänslig', 'Behöver ligga ner'], acts: [{ t: 'rest', s: 0, p: 0, d: 60 }] },
      { sleep: 8.5, sq: 4, rested: 'partly', energy: [3, 3], acts: [{ t: 'walk', s: 1, p: 2, d: 30 }, { t: 'rest', s: 0, p: 0, d: 30 }] },
      { sleep: 8.0, sq: 4, rested: 'yes', energy: [4, 4], acts: [{ t: 'gym', s: 2, p: 3, d: 60 }, { t: 'rest', s: 0, p: 0, d: 30 }] },
      { sleep: 7.0, sq: 3, rested: 'partly', energy: [4, 3], acts: [{ t: 'screen', s: 3, p: 1, d: 180 }, { t: 'noisy', s: 3, p: 2, d: 60, note: 'Handlade i rusning' }] },
      { sleep: 6.5, sq: 2, rested: 'no', energy: [2, 2], dip: true, syms: ['Svårt att fokusera', 'Huvudvärk'], acts: [{ t: 'rest', s: 0, p: 0, d: 60 }, { t: 'calm', s: 1, p: 1, d: 30 }] },
      { sleep: 8.0, sq: 4, rested: 'yes', energy: [4], acts: [{ t: 'walk', s: 1, p: 2, d: 30 }] }
    ];

    scenarios.forEach((sc, idx) => {
      const dt = new Date(today);
      dt.setDate(today.getDate() - (scenarios.length - 1 - idx));
      const iso = formatDateISO(dt);

      entries.push({
        id: makeId(),
        kind: 'sleep',
        date: iso,
        time: '08:00',
        hours: sc.sleep,
        quality: sc.sq,
        rested: sc.rested,
        note: ''
      });

      sc.acts.forEach((a, aIdx) => {
        entries.push({
          id: makeId(),
          kind: 'activity',
          date: iso,
          time: aIdx === 0 ? '11:00' : '15:30',
          activityType: a.t,
          sensory: a.s,
          physical: a.p,
          duration: a.d,
          note: a.note || ''
        });
      });

      entries.push({
        id: makeId(),
        kind: 'energy',
        date: iso,
        time: '09:00',
        level: sc.energy[0],
        period: 'morning',
        symptoms: [],
        note: ''
      });

      if (sc.energy[1] !== undefined) {
        entries.push({
          id: makeId(),
          kind: 'energy',
          date: iso,
          time: '17:30',
          level: sc.energy[1],
          period: sc.dip ? 'dip' : 'evening',
          symptoms: sc.syms || [],
          note: ''
        });
      }
    });

    return { version: 1, entries };
  }

  global.LugnStorage = {
    ACTIVITY_TYPES,
    SYMPTOMS,
    createEmptyData,
    loadData,
    saveData,
    getTheme,
    setTheme,
    formatDateISO,
    parseDateISO,
    addDaysISO,
    currentTimeHHMM,
    makeId,
    generateDemoData
  };
})(window);
