// ARSLANOĞLU Eğitim Sistemleri — State & Persistence Store
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluStore = (() => {
  const STORAGE_KEY_STATE = 'arslanoglu_egitim_current_v1';
  const STORAGE_KEY_SETTINGS = 'arslanoglu_egitim_settings_v1';
  const STORAGE_KEY_ARCHIVE = 'arslanoglu_egitim_archive_v1';

  const BRAND = {
    company: 'ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ',
    appName: 'ARSLANOĞLU Eğitim Sistemleri',
    defaultLogoUrl: './assets/logo-badge.png'
  };

  function todayISO() {
    const d = new Date();
    const tz = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return tz.toISOString().slice(0, 10);
  }

  function uid() {
    return 'q_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function createDefaultMeta() {
    return {
      schoolName: '',
      title: 'Kazanım Değerlendirme Çalışma Kağıdı',
      subject: 'Türkçe',
      level: '8. Sınıf (LGS)',
      teacherName: '',
      date: todayISO(),
      optionCount: 4,
      showStudentBar: true,
      showLogo: true,
      customLogoDataUrl: '',
      theme: 'navy',
      fontSize: 'md',
      compactLevel: 0,
      balanceLastPage: true,
      showWatermark: false,
      answerKeyPlacement: 'backPage', // 'backPage' | 'bottomLastPage' | 'none'
      includeSolutions: true
    };
  }

  function createSampleQuestions() {
    return [
      {
        id: uid(),
        passage: 'Bir toplumun kültürel hafızası, yalnızca yazılı tarih kitaplarında değil; atasözlerinde, türkülerde ve günlük konuşma dilinin ince kıvrımlarında yaşar. Dilini koruyan milletler, geçmişle gelecek arasındaki köprüyü sağlam tutar.',
        stem: 'Bu parçada asıl vurgulanmak istenen düşünce aşağıdakilerden hangisidir?',
        imageDataUrl: '',
        options: {
          A: 'Tarih kitapları kültürel mirası aktarmada yetersiz kalmaktadır.',
          B: 'Dil, bir milletin kültürel sürekliliğini sağlayan en temel unsurdur.',
          C: 'Türküler yalnızca sözlü kültür dönemine ait edebi ürünlerdir.',
          D: 'Günlük konuşma dili zamanla yazı dilinin yerini almaktadır.'
        },
        answer: 'B',
        topicTag: 'Paragrafta Ana Düşünce',
        conceptNote: 'Bir paragrafta yazarın okuyucuya iletmek istediği temel mesaja "ana düşünce" denir. Ana düşünce genellikle paragrafın bütününü kapsar ve çoğu zaman son cümlede özetlenir.',
        solution: 'Parçada dilin kültürel hafızayı taşıdığı ve geçmişle gelecek arasında sağlam bir köprü kurduğu vurgulanmaktadır. Bu nedenle B seçeneği ana düşünceyi tam karşılar; diğer seçenekler metinde yer almayan aşırı genellemeler içerir.'
      },
      {
        id: uid(),
        passage: '',
        stem: 'Aşağıdaki cümlelerin hangisinde "neden-sonuç" ilişkisi vardır?',
        imageDataUrl: '',
        options: {
          A: 'Sınavda yüksek puan almak için düzenli olarak paragraf çözüyor.',
          B: 'Sabah erken saatlerde yağan yoğun kar yüzünden yollar kapandı.',
          C: 'Kitabı zamanında bitirebilirsen kütüphaneye birlikte gideriz.',
          D: 'Yeni açılan sergiyi gezmek üzere arkadaşlarıyla müzeye gitti.'
        },
        answer: 'B',
        topicTag: 'Cümlede Anlam — Neden-Sonuç',
        conceptNote: 'Neden-sonuç cümlelerinde eylemin gerçekleşme sebebi de sonucu da gerçekleşmiştir ("-dığı için, yüzünden, nedeniyle"). Amaç-sonuçta ise amaç henüz gerçekleşmemiştir ("-mek için, -mek üzere").',
        solution: 'B seçeneğinde karın yağması (neden) ve yolların kapanması (sonuç) birlikte gerçekleşmiştir. A ve D amaç-sonuç, C ise koşul-sonuç cümlesidir.'
      },
      {
        id: uid(),
        passage: 'I. Bilimsel araştırmalar merak duygusuyla başlar.\nII. Gözlem ve deney, hipotezleri doğrulamanın temel yoludur.\nIII. Elde edilen bulgular farklı uzmanlarca tekrar sınanır.\nIV. Bu süreç, bilginin güvenilirliğini artırır.',
        stem: 'Numaralanmış cümlelerle ilgili aşağıdakilerden hangisi söylenemez?',
        imageDataUrl: '',
        options: {
          A: 'I. cümlede bilimsel sürecin başlangıç noktasına değinilmiştir.',
          B: 'II. cümlede doğrulama yöntemleri belirtilmiştir.',
          C: 'III. cümlede karşılaştırmaya yer verilmiştir.',
          D: 'IV. cümlede önceki yargıların doğurduğu sonuç açıklanmıştır.'
        },
        answer: 'C',
        topicTag: 'Numaralanmış Cümlelerde Anlam',
        conceptNote: 'Öncüllü sorularda her cümleyi karşılık gelen seçenekle tek tek eşleştirmek gerekir. Karşılaştırma cümlelerinde en az iki varlık veya kavram ortak/farklı yönleriyle kıyaslanır ("daha, en, göre, oysa").',
        solution: 'III. cümlede bulguların uzmanlarca tekrar sınanmasından söz edilmektedir; herhangi iki kavram arasında karşılaştırma yapılmamıştır. Bu yüzden C söylenemez.'
      },
      {
        id: uid(),
        passage: '',
        stem: '"Göz" sözcüğü aşağıdaki cümlelerin hangisinde deyim içinde kullanılmamıştır?',
        imageDataUrl: '',
        options: {
          A: 'Uzun zamandır görmediği arkadaşını karşısında görünce gözleri doldu.',
          B: 'Çalışma masasının sol üst gözündeki defteri bana uzatır mısın?',
          C: 'Projedeki küçük ayrıntılar bile deneyimli mimarın gözünden kaçmadı.',
          D: 'Yeni kurulan takımda sergilediği performansla kısa sürede göze girdi.'
        },
        answer: 'B',
        topicTag: 'Sözcükte Anlam — Deyimler',
        conceptNote: 'Deyimler, en az iki sözcükten oluşan ve genellikle mecaz anlam taşıyan kalıplaşmış söz öbekleridir ("gözü dolmak, gözden kaçmamak, göze girmek"). Yan anlam ise gerçek anlama bağlı somut benzerliktir.',
        solution: 'B seçeneğinde "masanın gözü" ifadesi çekmece anlamında yan anlamlıdır, deyim değildir. A, C ve D seçeneklerinde "göz" sözcüğü deyim içinde kullanılmıştır.'
      },
      {
        id: uid(),
        passage: 'Bir okuldaki 8. sınıf öğrencilerinin seçtikleri kulüplerle ilgili şunlar bilinmektedir:\n• Spor kulübüne katılanlar, müzik kulübüne katılanlardan fazladır.\n• Satranç kulübüne katılanların sayısı, bilim kulübüne katılanlara eşittir.\n• En az öğrenci müzik kulübündedir.',
        stem: 'Bu bilgilere göre aşağıdakilerden hangisi kesinlikle doğrudur?',
        imageDataUrl: '',
        options: {
          A: 'En fazla öğrenci spor kulübündedir.',
          B: 'Bilim kulübündeki öğrenci sayısı müzik kulübünden fazladır.',
          C: 'Spor kulübündeki öğrenci sayısı satranç kulübünden azdır.',
          D: 'Satranç kulübünde spor kulübünden fazla öğrenci vardır.'
        },
        answer: 'B',
        topicTag: 'Sözel Mantık ve Muhakeme',
        conceptNote: 'Sözel mantık sorularında kesin verilen en alt veya en üst sınır ("en az / en çok") çözümün anahtarıdır. Kesinlik sorulan sorularda ihtimal barındıran yargılar elenir.',
        solution: 'En az öğrenci müzik kulübünde olduğu kesin verildiğine göre diğer tüm kulüpler (bilim kulübü dahil) müzik kulübünden fazladır. Spor ile satranç arasındaki sıralama kesin bilinemediği için A, C ve D kesin değildir.'
      },
      {
        id: uid(),
        passage: '',
        stem: 'Aşağıdaki cümlelerin hangisinde yazım yanlışı yapılmıştır?',
        imageDataUrl: '',
        options: {
          A: '29 Ekim 1923 tarihinde Cumhuriyet ilan edildi.',
          B: 'Toplantıya katılan herkes öneriyi olumlu karşıladı.',
          C: 'Kitaptaki bazı bölümleri bir kaç kez daha okudum.',
          D: 'Ankara Kalesi, şehrin en eski yerleşim alanlarından biridir.'
        },
        answer: 'C',
        topicTag: 'Yazım Kuralları — Birleşik Sözcükler',
        conceptNote: 'Belgisiz sıfat ve zamir olan "birkaç, biraz, birçok, herhangi, hiçbir" sözcükleri TDK kurallarına göre daima bitişik yazılır.',
        solution: 'C seçeneğinde "bir kaç" ayrı yazıldığı için yazım yanlışı vardır; doğrusu "birkaç" biçiminde bitişik yazılmalıdır.'
      },
      {
        id: uid(),
        passage: 'Güneş ufuktan ağır ağır yükselirken, köyün dar sokaklarından taze ekmek kokusu yayılıyordu. Taş fırının önündeki küçük taburelerde oturan yaşlılar, çaylarını yudumlarken eski hasat günlerini anlatıyordu.',
        stem: 'Bu metnin anlatımında aşağıdaki duyuların hangisinden yararlanılmamıştır?',
        imageDataUrl: '',
        options: {
          A: 'Görme',
          B: 'Koklama',
          C: 'İşitme',
          D: 'Dokunma'
        },
        answer: 'D',
        topicTag: 'Metinde Duyular',
        conceptNote: 'Betimleyici metinlerde beş duyudan (görme, işitme, koklama, tatma, dokunma) yararlanılır. Olumsuz soru kökünde ("yararlanılmamıştır") metindeki her ipucunu ilgili duyuyla eşleştirmek gerekir.',
        solution: 'Güneşin yükselmesi (görme), taze ekmek kokusu (koklama) ve eski günlerin anlatılması (işitme) duyularına yer verilmiştir; dokunma duyusuna ait bir ayrıntı yoktur.'
      },
      {
        id: uid(),
        passage: '',
        stem: 'Aşağıdaki cümlelerin hangisinde virgül (,) diğerlerinden farklı bir görevde kullanılmıştır?',
        imageDataUrl: '',
        options: {
          A: 'Defterini, kalemini ve cetvelini çantasına yerleştirdi.',
          B: 'Bahçede elma, armut, kiraz ağaçları çiçek açmıştı.',
          C: 'Yazar, son romanında çocukluk anılarına geniş yer vermiş.',
          D: 'Kırmızı, mavi ve sarı renkli kartonları masaya dizdi.'
        },
        answer: 'C',
        topicTag: 'Noktalama İşaretleri — Virgül',
        conceptNote: 'Virgül; (1) eş görevli sözcükleri ayırmak, (2) uzun cümlelerde yüklemden uzak düşen özneyi belirtmek ve (3) sıralı cümleleri ayırmak gibi farklı görevlerde kullanılır.',
        solution: 'A, B ve D seçeneklerinde virgül eş görevli sözcükleri ayırmıştır. C seçeneğinde ise "Yazar," sözcüğünden sonra gelerek özneyi vurgulama görevinde kullanılmıştır.'
      }
    ];
  }

  let settings = {
    geminiApiKey: '',
    claudeApiKey: '',
    openrouterApiKey: '',
    groqApiKey: '',
    openaiApiKey: '',
    proxyUrl: '',
    geminiModel: 'gemini-2.5-flash'
  };

  let state = {
    meta: createDefaultMeta(),
    questions: []
  };

  let savedWorksheets = [];
  const listeners = new Set();

  function load() {
    try {
      const rawSettings = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (rawSettings) {
        settings = { ...settings, ...JSON.parse(rawSettings) };
      }
    } catch (_) {}

    try {
      const rawState = localStorage.getItem(STORAGE_KEY_STATE);
      if (rawState) {
        const parsed = JSON.parse(rawState);
        state = {
          meta: { ...createDefaultMeta(), ...(parsed.meta || {}) },
          questions: Array.isArray(parsed.questions) ? parsed.questions : []
        };
      } else {
        // First launch: preload sample worksheet so user immediately sees the full 2-column A4 design
        state = {
          meta: createDefaultMeta(),
          questions: createSampleQuestions()
        };
      }
    } catch (_) {
      state = { meta: createDefaultMeta(), questions: createSampleQuestions() };
    }

    try {
      const rawArchive = localStorage.getItem(STORAGE_KEY_ARCHIVE);
      if (rawArchive) {
        savedWorksheets = JSON.parse(rawArchive);
      }
    } catch (_) {
      savedWorksheets = [];
    }
  }

  function persistState() {
    try {
      const compactState = {
        meta: state.meta,
        questions: state.questions.map(({ sourcePageDataUrl, ...rest }) => rest)
      };
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(compactState));
    } catch (e) {
      console.warn('Depolama sınırı uyarısı:', e);
    }
  }

  function persistSettings() {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (_) {}
  }

  function persistArchive() {
    try {
      localStorage.setItem(STORAGE_KEY_ARCHIVE, JSON.stringify(savedWorksheets));
    } catch (_) {}
  }

  function notify() {
    persistState();
    listeners.forEach((fn) => {
      try { fn(state, settings); } catch (e) { console.error(e); }
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function getSettings() {
    return settings;
  }

  function updateSettings(partial) {
    settings = { ...settings, ...partial };
    persistSettings();
    notify();
  }

  function updateMeta(partial) {
    state.meta = { ...state.meta, ...partial };
    notify();
  }

  function normalizeQuestion(q) {
    const opts = q.options || {};
    const cleaned = {
      A: String(opts.A || '').trim(),
      B: String(opts.B || '').trim(),
      C: String(opts.C || '').trim(),
      D: String(opts.D || '').trim()
    };
    if (opts.E !== undefined && String(opts.E).trim() !== '') {
      cleaned.E = String(opts.E).trim();
    }
    const ans = String(q.answer || '').trim().toUpperCase();
    return {
      id: q.id || uid(),
      passage: String(q.passage || '').trim(),
      stem: String(q.stem || '').trim(),
      imageDataUrl: q.imageDataUrl || '',
      hasVisual: Boolean(q.hasVisual),
      visualDescription: String(q.visualDescription || '').trim(),
      sourcePageDataUrl: q.sourcePageDataUrl || '',
      options: cleaned,
      answer: ['A', 'B', 'C', 'D', 'E'].includes(ans) ? ans : '',
      topicTag: String(q.topicTag || '').trim(),
      conceptNote: String(q.conceptNote || '').trim(),
      solution: String(q.solution || '').trim()
    };
  }

  function addQuestions(list) {
    const normalized = list.map(normalizeQuestion);
    state.questions = [...state.questions, ...normalized];
    // Auto-adjust optionCount if any incoming question has E option
    if (normalized.some((q) => q.options.E)) {
      state.meta.optionCount = 5;
    }
    notify();
  }

  function updateQuestion(id, patch) {
    state.questions = state.questions.map((q) =>
      q.id === id ? normalizeQuestion({ ...q, ...patch, id }) : q
    );
    notify();
  }

  function deleteQuestion(id) {
    state.questions = state.questions.filter((q) => q.id !== id);
    notify();
  }

  function moveQuestion(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.questions.length) return;
    const arr = [...state.questions];
    const [item] = arr.splice(index, 1);
    arr.splice(target, 0, item);
    state.questions = arr;
    notify();
  }

  function setAnswer(index, letter) {
    if (!state.questions[index]) return;
    state.questions[index] = {
      ...state.questions[index],
      answer: letter
    };
    notify();
  }

  function applyBulkAnswers(answersMap) {
    // answersMap: { 1: 'A', 2: 'C', ... } (1-based) or array of { index, answer, solution }
    const next = [...state.questions];
    if (Array.isArray(answersMap)) {
      answersMap.forEach((item) => {
        const idx = (item.number ? item.number - 1 : item.index);
        if (idx >= 0 && idx < next.length) {
          const ans = String(item.answer || '').trim().toUpperCase();
          next[idx] = {
            ...next[idx],
            answer: ['A', 'B', 'C', 'D', 'E'].includes(ans) ? ans : next[idx].answer,
            topicTag: item.topicTag !== undefined ? String(item.topicTag).trim() : next[idx].topicTag,
            conceptNote: item.conceptNote !== undefined ? String(item.conceptNote).trim() : next[idx].conceptNote,
            solution: item.solution !== undefined ? String(item.solution).trim() : next[idx].solution
          };
        }
      });
    } else {
      Object.entries(answersMap).forEach(([numStr, letter]) => {
        const idx = parseInt(numStr, 10) - 1;
        const ans = String(letter || '').trim().toUpperCase();
        if (idx >= 0 && idx < next.length && ['A', 'B', 'C', 'D', 'E'].includes(ans)) {
          next[idx] = { ...next[idx], answer: ans };
        }
      });
    }
    state.questions = next;
    notify();
  }

  function clearAnswers() {
    state.questions = state.questions.map((q) => ({ ...q, answer: '', topicTag: '', conceptNote: '', solution: '' }));
    notify();
  }

  function clearQuestions() {
    state.questions = [];
    notify();
  }

  function replaceQuestions(list) {
    state.questions = list.map(normalizeQuestion);
    notify();
  }

  function loadSample() {
    state = {
      meta: createDefaultMeta(),
      questions: createSampleQuestions()
    };
    notify();
  }

  function saveToArchive(customName) {
    const entry = {
      id: 'ws_' + Date.now().toString(36),
      name: (customName || state.meta.title || 'İsimsiz Çalışma Kağıdı').trim(),
      savedAt: new Date().toLocaleString('tr-TR'),
      questionCount: state.questions.length,
      subject: state.meta.subject,
      level: state.meta.level,
      snapshot: JSON.parse(JSON.stringify(state))
    };
    savedWorksheets = [entry, ...savedWorksheets].slice(0, 25);
    persistArchive();
    notify();
    return entry;
  }

  function loadFromArchive(id) {
    const found = savedWorksheets.find((w) => w.id === id);
    if (!found) return false;
    state = JSON.parse(JSON.stringify(found.snapshot));
    notify();
    return true;
  }

  function deleteFromArchive(id) {
    savedWorksheets = savedWorksheets.filter((w) => w.id !== id);
    persistArchive();
    notify();
  }

  function getArchive() {
    return savedWorksheets;
  }

  load();

  return {
    BRAND,
    uid,
    getState,
    getSettings,
    subscribe,
    updateSettings,
    updateMeta,
    addQuestions,
    updateQuestion,
    deleteQuestion,
    moveQuestion,
    setAnswer,
    applyBulkAnswers,
    clearAnswers,
    clearQuestions,
    replaceQuestions,
    loadSample,
    saveToArchive,
    loadFromArchive,
    deleteFromArchive,
    getArchive
  };
})();
