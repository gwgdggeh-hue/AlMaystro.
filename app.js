(() => {
  const DEV_CODE = '2468';
  const STORAGE_KEY = 'al_maestro_db_v1';
  const DB_NAME = 'AlMaestroFilesDB';
  const STORE_NAME = 'files';

  // --- IndexedDB for large files (notes, videos, audio) ---
  function openFilesDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveFileBlob(id, file) {
    const db = await openFilesDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id, blob: file, name: file.name, type: file.type });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getFileBlob(id) {
    const db = await openFilesDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteFileBlob(id) {
    const db = await openFilesDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
    });
  }

  // --- State & Seed ---
  function getDefaultData() {
    return {
      teachers: {
        'HIST2026': { name: 'المايسترو (حساب تجريبي)', code: 'HIST2026' }
      },
      exams: [
        {
          id: 'exam_demo_1',
          teacherCode: 'HIST2026',
          name: 'مراجعة الحملة الفرنسية على مصر',
          maxScore: 10,
          timeMinutes: 10,
          code: 'EX101',
          questions: [
            {
              text: 'متى وصلت الحملة الفرنسية إلى الإسكندرية؟',
              options: ['1798 م', '1801 م', '1805 م', '1789 م'],
              correct: 0
            },
            {
              text: 'من هو قائد الحملة الفرنسية عند وصولها إلى مصر؟',
              options: ['كليبر', 'مينو', 'نابليون بونابرت', 'نيلسون'],
              correct: 2
            }
          ]
        }
      ],
      notes: [],
      videos: [],
      mahmoud: [
        {
          id: 'mahmoud_welcome',
          title: 'مرحباً بكم في قسم معارف محمود',
          type: 'post',
          desc: 'هنا ينشر المبرمج محمود كليب أحدث المذكرات والفيديوهات والصوتيات المفيدة لجميع الطلاب والمدرسين.',
          fileId: null,
          fileName: '',
          createdAt: new Date().toLocaleDateString('ar-EG')
        }
      ],
      attempts: [],
      prefs: { dark: false, fontLg: false }
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const def = getDefaultData();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(def));
        return def;
      }
      return JSON.parse(raw);
    } catch {
      return getDefaultData();
    }
  }

  function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  }

  const state = {
    data: loadData(),
    session: { role: null, name: '', teacherCode: '' },
    draftQuestions: [],
    activeExam: null,
    examTimerId: null,
    secondsLeft: 0
  };

  // --- Helpers ---
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function showScreen(id) {
    $$('.screen').forEach((s) => s.classList.remove('active'));
    $(`#${id}`).classList.add('active');
    window.scrollTo(0, 0);
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyPrefs() {
    document.body.classList.toggle('dark', !!state.data.prefs.dark);
    document.body.classList.toggle('font-lg', !!state.data.prefs.fontLg);
  }

  function mountSettings(containerId) {
    const mount = $(`#${containerId}`);
    mount.innerHTML = '';
    const tpl = $('#tpl-settings').content.cloneNode(true);
    mount.appendChild(tpl);

    $('.js-toggle-theme', mount).addEventListener('click', () => {
      state.data.prefs.dark = !state.data.prefs.dark;
      saveData();
      applyPrefs();
      showToast(state.data.prefs.dark ? 'تم تفعيل الوضع الليلي' : 'تم تفعيل الوضع النهاري');
    });

    $('.js-toggle-font', mount).addEventListener('click', () => {
      state.data.prefs.fontLg = !state.data.prefs.fontLg;
      saveData();
      applyPrefs();
      showToast(state.data.prefs.fontLg ? 'تم تكبير الخط' : 'تم إعادة الخط للحجم العادي');
    });

    $('.js-reset-demo', mount).addEventListener('click', () => {
      if (confirm('هل تريد استعادة البيانات الافتراضية؟ سيتم حذف التغييرات المحلية.')) {
        state.data = getDefaultData();
        saveData();
        applyPrefs();
        showToast('تمت إعادة الضبط بنجاح');
        if (state.session.role === 'teacher') renderTeacherDashboard();
        if (state.session.role === 'student') renderStudentDashboard();
      }
    });
  }

  async function downloadStoredFile(fileId, fallbackName) {
    if (!fileId) return showToast('لا يوجد ملف مرفق');
    const rec = await getFileBlob(fileId);
    if (!rec || !rec.blob) return showToast('تعذر العثور على الملف على هذا الجهاز');
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = rec.name || fallbackName || 'file';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function openStoredFile(fileId) {
    if (!fileId) return showToast('لا يوجد ملف مرفق');
    const rec = await getFileBlob(fileId);
    if (!rec || !rec.blob) return showToast('تعذر العثور على الملف');
    const url = URL.createObjectURL(rec.blob);
    window.open(url, '_blank');
  }

  // --- Navigation ---
  $('#btn-welcome-start').addEventListener('click', () => showScreen('screen-role'));
  $$('.btn-back').forEach((btn) => {
    btn.addEventListener('click', () => showScreen(btn.dataset.back));
  });
  $('#btn-choose-student').addEventListener('click', () => showScreen('screen-student-login'));
  $('#btn-choose-teacher').addEventListener('click', () => showScreen('screen-teacher-login'));

  function setupBottomNav(screenId) {
    const screen = $(`#${screenId}`);
    $$('.nav-item', screen).forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.nav-item', screen).forEach((b) => b.classList.remove('active'));
        $$('.tab-panel', screen).forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`#${btn.dataset.target}`).classList.add('active');
      });
    });
  }
  setupBottomNav('screen-teacher-dash');
  setupBottomNav('screen-student-dash');

  // --- Teacher Login & Own Code ---
  $('#form-teacher-login').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#teacher-name-input').value.trim();
    const devCode = $('#teacher-dev-code-input').value.trim();
    if (!name) return showToast('من فضلك أدخل اسم المدرس');
    if (devCode !== DEV_CODE) {
      return showToast('❌ كود المبرمج غير صحيح');
    }

    // Find existing teacher code for this name or generate one
    let existingCode = Object.keys(state.data.teachers).find(
      (c) => state.data.teachers[c].name === name
    );
    if (!existingCode) {
      existingCode = 'T' + Math.floor(1000 + Math.random() * 9000);
      state.data.teachers[existingCode] = { name, code: existingCode };
      saveData();
    }

    state.session = { role: 'teacher', name, teacherCode: existingCode };
    showScreen('screen-teacher-dash');
    renderTeacherDashboard();
    showToast(`أهلاً بك يا أستاذ ${name}`);
  });

  $('#btn-teacher-logout').addEventListener('click', () => {
    state.session = { role: null, name: '', teacherCode: '' };
    showScreen('screen-role');
  });

  $('#form-teacher-own-code').addEventListener('submit', (e) => {
    e.preventDefault();
    const newCode = $('#teacher-own-code-input').value.trim().toUpperCase();
    if (!newCode || newCode.length < 3) return showToast('اكتب كوداً من 3 أحرف/أرقام على الأقل');
    const oldCode = state.session.teacherCode;
    if (newCode !== oldCode && state.data.teachers[newCode]) {
      return showToast('هذا الكود مستخدم بالفعل، اختر كوداً آخر');
    }

    // Migrate teacher's items to new code
    delete state.data.teachers[oldCode];
    state.data.teachers[newCode] = { name: state.session.name, code: newCode };
    state.data.exams.forEach((ex) => { if (ex.teacherCode === oldCode) ex.teacherCode = newCode; });
    state.data.notes.forEach((n) => { if (n.teacherCode === oldCode) n.teacherCode = newCode; });
    state.data.videos.forEach((v) => { if (v.teacherCode === oldCode) v.teacherCode = newCode; });

    state.session.teacherCode = newCode;
    saveData();
    $('#teacher-own-code-input').value = '';
    renderTeacherDashboard();
    showToast(`✅ تم تحديث كودك الخاص إلى ${newCode}`);
  });

  $('#btn-copy-teacher-code').addEventListener('click', () => {
    navigator.clipboard?.writeText(state.session.teacherCode);
    showToast(`تم نسخ الكود: ${state.session.teacherCode}`);
  });

  // --- Teacher: Exam Builder (Add / Edit / Delete) ---
  function renderDraftQuestions() {
    const list = $('#draft-questions-list');
    if (!state.draftQuestions.length) {
      list.innerHTML = '<div class="hint-text">لم يتم إضافة أسئلة بعد.</div>';
      return;
    }
    list.innerHTML = state.draftQuestions
      .map(
        (q, idx) => `
      <div class="draft-item">
        <div>
          <strong>${idx + 1}. ${escapeHtml(q.text)}</strong>
          <div class="item-meta">الإجابة الصحيحة: ${escapeHtml(q.options[q.correct])}</div>
        </div>
        <button type="button" class="btn btn-sm btn-danger" data-del-q="${idx}">حذف</button>
      </div>`
      )
      .join('');

    $$('[data-del-q]', list).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.draftQuestions.splice(Number(btn.dataset.delQ), 1);
        renderDraftQuestions();
      });
    });
  }

  $('#btn-add-question').addEventListener('click', () => {
    const text = $('#q-text').value.trim();
    const options = [0, 1, 2, 3].map((i) => $(`#q-opt-${i}`).value.trim());
    const correct = Number($('input[name="correct-opt"]:checked').value);

    if (!text || options.some((o) => !o)) {
      return showToast('من فضلك اكتب السؤال والـ 4 اختيارات كاملة');
    }
    state.draftQuestions.push({ text, options, correct });
    $('#q-text').value = '';
    [0, 1, 2, 3].forEach((i) => ($(`#q-opt-${i}`).value = ''));
    renderDraftQuestions();
    showToast('تمت إضافة السؤال للقائمة');
  });

  function resetExamForm() {
    $('#edit-exam-id').value = '';
    $('#exam-form-title').textContent = '➕ إضافة امتحان جديد';
    $('#btn-cancel-edit-exam').classList.add('hidden');
    $('#form-create-exam').reset();
    state.draftQuestions = [];
    renderDraftQuestions();
  }

  $('#btn-cancel-edit-exam').addEventListener('click', resetExamForm);

  $('#form-create-exam').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.draftQuestions.length) {
      return showToast('أضف سؤالاً واحداً على الأقل قبل حفظ الامتحان');
    }
    const editId = $('#edit-exam-id').value;
    const payload = {
      id: editId || uid('exam'),
      teacherCode: state.session.teacherCode,
      name: $('#exam-name').value.trim(),
      maxScore: Number($('#exam-score').value),
      timeMinutes: Number($('#exam-time').value),
      code: $('#exam-code').value.trim().toUpperCase(),
      questions: [...state.draftQuestions]
    };

    if (editId) {
      const idx = state.data.exams.findIndex((x) => x.id === editId);
      if (idx !== -1) state.data.exams[idx] = payload;
      showToast('✅ تم تعديل الامتحان بنجاح');
    } else {
      state.data.exams.unshift(payload);
      showToast('✅ تم حفظ الامتحان بنجاح');
    }
    saveData();
    resetExamForm();
    renderTeacherExams();
  });

  function renderTeacherExams() {
    const container = $('#teacher-exams-list');
    const exams = state.data.exams.filter((x) => x.teacherCode === state.session.teacherCode);
    if (!exams.length) {
      container.innerHTML = '<div class="empty-state">لم تضف أي امتحانات بعد.</div>';
      return;
    }
    container.innerHTML = exams
      .map(
        (ex) => `
      <div class="item-card">
        <div class="item-top">
          <div>
            <div class="item-title">${escapeHtml(ex.name)}</div>
            <div class="item-meta">كود الامتحان: <strong>${escapeHtml(ex.code)}</strong> • الدرجة: ${ex.maxScore} • الوقت: ${ex.timeMinutes} دقيقة • الأسئلة: ${ex.questions.length}</div>
          </div>
        </div>
        <div class="item-actions">
          <button class="btn btn-sm btn-gold" data-edit-exam="${ex.id}">✏️ تعديل</button>
          <button class="btn btn-sm btn-danger" data-del-exam="${ex.id}">🗑️ حذف</button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-edit-exam]', container).forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.data.exams.find((x) => x.id === btn.dataset.editExam);
        if (!ex) return;
        $('#edit-exam-id').value = ex.id;
        $('#exam-name').value = ex.name;
        $('#exam-score').value = ex.maxScore;
        $('#exam-time').value = ex.timeMinutes;
        $('#exam-code').value = ex.code;
        state.draftQuestions = ex.questions.map((q) => ({ ...q, options: [...q.options] }));
        $('#exam-form-title').textContent = `✏️ تعديل: ${ex.name}`;
        $('#btn-cancel-edit-exam').classList.remove('hidden');
        renderDraftQuestions();
        window.scrollTo(0, 0);
      });
    });

    $$('[data-del-exam]', container).forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('هل أنت متأكد من حذف هذا الامتحان؟')) return;
        state.data.exams = state.data.exams.filter((x) => x.id !== btn.dataset.delExam);
        saveData();
        renderTeacherExams();
        showToast('تم حذف الامتحان');
      });
    });
  }

  // --- Teacher: Notes ---
  $('#form-add-note').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#note-title').value.trim();
    const file = $('#note-file').files[0];
    if (!title || !file) return showToast('اختر ملف المذكرة واكتب اسمها');
    const fileId = uid('file_note');
    await saveFileBlob(fileId, file);
    state.data.notes.unshift({
      id: uid('note'),
      teacherCode: state.session.teacherCode,
      title,
      fileId,
      fileName: file.name,
      createdAt: new Date().toLocaleDateString('ar-EG')
    });
    saveData();
    $('#form-add-note').reset();
    renderTeacherNotes();
    showToast('✅ تم رفع المذكرة بنجاح');
  });

  function renderTeacherNotes() {
    const container = $('#teacher-notes-list');
    const notes = state.data.notes.filter((n) => n.teacherCode === state.session.teacherCode);
    if (!notes.length) {
      container.innerHTML = '<div class="empty-state">لا توجد مذكرات مرفوعة بعد.</div>';
      return;
    }
    container.innerHTML = notes
      .map(
        (n) => `
      <div class="item-card">
        <div class="item-title">📄 ${escapeHtml(n.title)}</div>
        <div class="item-meta">${escapeHtml(n.fileName)} • ${n.createdAt}</div>
        <div class="item-actions">
          <button class="btn btn-sm btn-outline" data-open-file="${n.fileId}">عرض</button>
          <button class="btn btn-sm btn-danger" data-del-note="${n.id}" data-file-id="${n.fileId}">حذف</button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-open-file]', container).forEach((b) => b.addEventListener('click', () => openStoredFile(b.dataset.openFile)));
    $$('[data-del-note]', container).forEach((b) => {
      b.addEventListener('click', async () => {
        await deleteFileBlob(b.dataset.fileId);
        state.data.notes = state.data.notes.filter((n) => n.id !== b.dataset.delNote);
        saveData();
        renderTeacherNotes();
        showToast('تم حذف المذكرة');
      });
    });
  }

  // --- Teacher: Videos ---
  $('#form-add-video').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#video-title').value.trim();
    const file = $('#video-file').files[0];
    if (!title || !file) return showToast('اختر الفيديو واكتب اسمه');
    const fileId = uid('file_vid');
    await saveFileBlob(fileId, file);
    state.data.videos.unshift({
      id: uid('vid'),
      teacherCode: state.session.teacherCode,
      title,
      fileId,
      fileName: file.name,
      createdAt: new Date().toLocaleDateString('ar-EG')
    });
    saveData();
    $('#form-add-video').reset();
    renderTeacherVideos();
    showToast('✅ تم رفع الفيديو بنجاح');
  });

  function renderTeacherVideos() {
    const container = $('#teacher-videos-list');
    const videos = state.data.videos.filter((v) => v.teacherCode === state.session.teacherCode);
    if (!videos.length) {
      container.innerHTML = '<div class="empty-state">لا توجد فيديوهات مرفوعة بعد.</div>';
      return;
    }
    container.innerHTML = videos
      .map(
        (v) => `
      <div class="item-card">
        <div class="item-title">🎬 ${escapeHtml(v.title)}</div>
        <div class="item-meta">${escapeHtml(v.fileName)} • ${v.createdAt}</div>
        <div class="item-actions">
          <button class="btn btn-sm btn-outline" data-open-file="${v.fileId}">تشغيل</button>
          <button class="btn btn-sm btn-danger" data-del-vid="${v.id}" data-file-id="${v.fileId}">حذف</button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-open-file]', container).forEach((b) => b.addEventListener('click', () => openStoredFile(b.dataset.openFile)));
    $$('[data-del-vid]', container).forEach((b) => {
      b.addEventListener('click', async () => {
        await deleteFileBlob(b.dataset.fileId);
        state.data.videos = state.data.videos.filter((v) => v.id !== b.dataset.delVid);
        saveData();
        renderTeacherVideos();
        showToast('تم حذف الفيديو');
      });
    });
  }

  // --- Mahmoud's Knowledge ---
  $('#form-add-mahmoud').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#mahmoud-title').value.trim();
    const type = $('#mahmoud-type').value;
    const desc = $('#mahmoud-desc').value.trim();
    const file = $('#mahmoud-file').files[0];

    let fileId = null;
    let fileName = '';
    if (file) {
      fileId = uid('file_mah');
      fileName = file.name;
      await saveFileBlob(fileId, file);
    }

    state.data.mahmoud.unshift({
      id: uid('mah'),
      title,
      type,
      desc,
      fileId,
      fileName,
      createdAt: new Date().toLocaleDateString('ar-EG')
    });
    saveData();
    $('#form-add-mahmoud').reset();
    renderMahmoudList('teacher-mahmoud-list', true);
    showToast('🌟 تم النشر في معارف محمود');
  });

  async function renderMahmoudList(containerId, canDelete) {
    const container = $(`#${containerId}`);
    const items = state.data.mahmoud;
    if (!items.length) {
      container.innerHTML = '<div class="empty-state">لا يوجد محتوى منشور حالياً.</div>';
      return;
    }

    const icons = { note: '📄', video: '🎬', audio: '🎵', post: '📝' };
    container.innerHTML = items
      .map(
        (m) => `
      <div class="item-card">
        <div class="item-title">${icons[m.type] || '🌟'} ${escapeHtml(m.title)}</div>
        ${m.desc ? `<p class="item-meta">${escapeHtml(m.desc)}</p>` : ''}
        <div class="item-meta">${m.fileName ? escapeHtml(m.fileName) + ' • ' : ''}${m.createdAt}</div>
        <div id="media-slot-${containerId}-${m.id}"></div>
        <div class="item-actions">
          ${m.fileId ? `<button class="btn btn-sm btn-primary" data-dl-file="${m.fileId}" data-dl-name="${escapeHtml(m.fileName)}">⬇️ تنزيل على الموبايل</button>` : ''}
          ${m.fileId ? `<button class="btn btn-sm btn-outline" data-open-file="${m.fileId}">👁️ فتح</button>` : ''}
          ${canDelete ? `<button class="btn btn-sm btn-danger" data-del-mah="${m.id}" data-file-id="${m.fileId || ''}">حذف</button>` : ''}
        </div>
      </div>`
      )
      .join('');

    // Inline video/audio players
    for (const m of items) {
      if (m.fileId && (m.type === 'video' || m.type === 'audio')) {
        const rec = await getFileBlob(m.fileId);
        if (rec && rec.blob) {
          const url = URL.createObjectURL(rec.blob);
          const slot = $(`#media-slot-${containerId}-${m.id}`);
          if (slot) {
            slot.innerHTML = m.type === 'video'
              ? `<video class="media-player" controls src="${url}"></video>`
              : `<audio class="media-player" controls src="${url}"></audio>`;
          }
        }
      }
    }

    $$('[data-dl-file]', container).forEach((b) =>
      b.addEventListener('click', () => downloadStoredFile(b.dataset.dlFile, b.dataset.dlName))
    );
    $$('[data-open-file]', container).forEach((b) =>
      b.addEventListener('click', () => openStoredFile(b.dataset.openFile))
    );
    if (canDelete) {
      $$('[data-del-mah]', container).forEach((b) => {
        b.addEventListener('click', async () => {
          if (b.dataset.fileId) await deleteFileBlob(b.dataset.fileId);
          state.data.mahmoud = state.data.mahmoud.filter((x) => x.id !== b.dataset.delMah);
          saveData();
          renderMahmoudList(containerId, true);
          showToast('تم الحذف');
        });
      });
    }
  }

  function renderTeacherDashboard() {
    $('#teacher-greeting').textContent = `أهلاً أ. ${state.session.name}`;
    $('#teacher-own-code-display').textContent = state.session.teacherCode;
    renderDraftQuestions();
    renderTeacherExams();
    renderTeacherNotes();
    renderTeacherVideos();
    renderMahmoudList('teacher-mahmoud-list', true);
    mountSettings('teacher-settings-mount');
  }

  // --- Student Flow ---
  $('#form-student-login').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#student-name-input').value.trim();
    const tCode = $('#student-teacher-code-input').value.trim().toUpperCase();
    if (!name || !tCode) return showToast('أدخل اسمك وكود المدرس');

    if (!state.data.teachers[tCode]) {
      return showToast('❌ كود المدرس غير موجود، تأكد من الكود مع مدرسك');
    }

    state.session = { role: 'student', name, teacherCode: tCode };
    showScreen('screen-student-dash');
    renderStudentDashboard();
    showToast(`أهلاً بك يا ${name}`);
  });

  $('#btn-student-logout').addEventListener('click', () => {
    clearInterval(state.examTimerId);
    state.session = { role: null, name: '', teacherCode: '' };
    showScreen('screen-role');
  });

  // --- Student: Enter & Auto-Grade Exam ---
  $('#form-enter-exam').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#student-exam-code-input').value.trim().toUpperCase();
    const exam = state.data.exams.find(
      (x) => x.teacherCode === state.session.teacherCode && x.code === code
    );
    if (!exam) return showToast('❌ كود الامتحان غير صحيح لهذا المدرس');

    startExamRunner(exam);
  });

  function startExamRunner(exam) {
    state.activeExam = exam;
    state.secondsLeft = exam.timeMinutes * 60;
    $('#student-exam-entry').classList.add('hidden');
    $('#student-exam-result').classList.add('hidden');
    $('#student-exam-runner').classList.remove('hidden');

    $('#runner-exam-title').textContent = exam.name;
    $('#runner-exam-meta').textContent = `الدرجة النهائية: ${exam.maxScore} • عدد الأسئلة: ${exam.questions.length}`;

    const qContainer = $('#runner-questions-container');
    qContainer.innerHTML = exam.questions
      .map(
        (q, qi) => `
      <div class="runner-q-card">
        <div class="runner-q-title">${qi + 1}. ${escapeHtml(q.text)}</div>
        ${q.options
          .map(
            (opt, oi) => `
          <label class="runner-opt">
            <input type="radio" name="ans-${qi}" value="${oi}" />
            <span>${escapeHtml(opt)}</span>
          </label>`
          )
          .join('')}
      </div>`
      )
      .join('');

    updateTimerUI();
    clearInterval(state.examTimerId);
    state.examTimerId = setInterval(() => {
      state.secondsLeft--;
      updateTimerUI();
      if (state.secondsLeft <= 0) {
        clearInterval(state.examTimerId);
        showToast('⏰ انتهى وقت الامتحان، تم التسليم تلقائياً');
        gradeActiveExam();
      }
    }, 1000);
  }

  function updateTimerUI() {
    const m = String(Math.floor(Math.max(0, state.secondsLeft) / 60)).padStart(2, '0');
    const s = String(Math.max(0, state.secondsLeft) % 60).padStart(2, '0');
    $('#exam-timer-badge').textContent = `⏱️ ${m}:${s}`;
  }

  $('#btn-submit-exam').addEventListener('click', () => {
    if (confirm('هل تريد تسليم الامتحان الآن؟')) {
      clearInterval(state.examTimerId);
      gradeActiveExam();
    }
  });

  function gradeActiveExam() {
    const exam = state.activeExam;
    if (!exam) return;
    let correctCount = 0;
    const answers = exam.questions.map((q, qi) => {
      const checked = $(`input[name="ans-${qi}"]:checked`);
      const chosen = checked ? Number(checked.value) : -1;
      const isCorrect = chosen === q.correct;
      if (isCorrect) correctCount++;
      return { question: q.text, options: q.options, correct: q.correct, chosen, isCorrect };
    });

    const earned = Math.round((correctCount / exam.questions.length) * exam.maxScore * 10) / 10;
    const attempt = {
      id: uid('att'),
      studentName: state.session.name,
      teacherCode: state.session.teacherCode,
      examName: exam.name,
      examCode: exam.code,
      earned,
      maxScore: exam.maxScore,
      correctCount,
      totalQuestions: exam.questions.length,
      date: new Date().toLocaleString('ar-EG'),
      answers
    };

    state.data.attempts.unshift(attempt);
    saveData();
    state.activeExam = null;

    $('#student-exam-runner').classList.add('hidden');
    const resBox = $('#student-exam-result');
    resBox.classList.remove('hidden');
    resBox.innerHTML = `
      <h3>🎉 نتيجتك في ${escapeHtml(attempt.examName)}</h3>
      <p class="item-meta">حصلت على <strong>${attempt.earned} من ${attempt.maxScore}</strong> (${attempt.correctCount} من ${attempt.totalQuestions} إجابات صحيحة)</p>
      <div class="item-actions">
        <button class="btn btn-primary" id="btn-review-now">🔍 مراجعة التصحيح</button>
        <button class="btn btn-outline" id="btn-back-exam-entry">دخول امتحان آخر</button>
      </div>
    `;

    $('#btn-review-now').addEventListener('click', () => openReviewModal(attempt));
    $('#btn-back-exam-entry').addEventListener('click', () => {
      resBox.classList.add('hidden');
      $('#student-exam-entry').classList.remove('hidden');
      $('#student-exam-code-input').value = '';
    });

    renderStudentMyExams();
  }

  function openReviewModal(attempt) {
    $('#modal-review-title').textContent = `مراجعة: ${attempt.examName} (${attempt.earned}/${attempt.maxScore})`;
    $('#modal-review-body').innerHTML = attempt.answers
      .map(
        (a, i) => `
      <div class="review-item ${a.isCorrect ? 'ok' : 'bad'}">
        <strong>${i + 1}. ${escapeHtml(a.question)}</strong>
        <div>إجابتك: ${a.chosen >= 0 ? escapeHtml(a.options[a.chosen]) : 'لم تجب'}</div>
        <div>الإجابة الصحيحة: <strong>${escapeHtml(a.options[a.correct])}</strong></div>
      </div>`
      )
      .join('');
    $('#modal-review').classList.remove('hidden');
  }

  $('#btn-close-review').addEventListener('click', () => $('#modal-review').classList.add('hidden'));
  $('.modal-backdrop').addEventListener('click', () => $('#modal-review').classList.add('hidden'));

  // --- Student: Notes, Videos, My Exams ---
  function renderStudentNotes() {
    const container = $('#student-notes-list');
    const notes = state.data.notes.filter((n) => n.teacherCode === state.session.teacherCode);
    if (!notes.length) {
      container.innerHTML = '<div class="empty-state">لم يضف المدرس مذكرات حتى الآن.</div>';
      return;
    }
    container.innerHTML = notes
      .map(
        (n) => `
      <div class="item-card">
        <div class="item-title">📄 ${escapeHtml(n.title)}</div>
        <div class="item-meta">${escapeHtml(n.fileName)} • ${n.createdAt}</div>
        <div class="item-actions">
          <button class="btn btn-sm btn-primary" data-dl-file="${n.fileId}" data-dl-name="${escapeHtml(n.fileName)}">⬇️ تنزيل على الموبايل</button>
          <button class="btn btn-sm btn-outline" data-open-file="${n.fileId}">👁️ فتح</button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-dl-file]', container).forEach((b) =>
      b.addEventListener('click', () => downloadStoredFile(b.dataset.dlFile, b.dataset.dlName))
    );
    $$('[data-open-file]', container).forEach((b) =>
      b.addEventListener('click', () => openStoredFile(b.dataset.openFile))
    );
  }

  async function renderStudentVideos() {
    const container = $('#student-videos-list');
    const videos = state.data.videos.filter((v) => v.teacherCode === state.session.teacherCode);
    if (!videos.length) {
      container.innerHTML = '<div class="empty-state">لم يضف المدرس فيديوهات حتى الآن.</div>';
      return;
    }
    container.innerHTML = videos
      .map(
        (v) => `
      <div class="item-card">
        <div class="item-title">🎬 ${escapeHtml(v.title)}</div>
        <div class="item-meta">${escapeHtml(v.fileName)} • ${v.createdAt}</div>
        <div id="svid-slot-${v.id}"></div>
        <div class="item-actions">
          <button class="btn btn-sm btn-primary" data-dl-file="${v.fileId}" data-dl-name="${escapeHtml(v.fileName)}">⬇️ تنزيل الفيديو على الموبايل</button>
        </div>
      </div>`
      )
      .join('');

    for (const v of videos) {
      const rec = await getFileBlob(v.fileId);
      if (rec && rec.blob) {
        const url = URL.createObjectURL(rec.blob);
        const slot = $(`#svid-slot-${v.id}`);
        if (slot) slot.innerHTML = `<video class="media-player" controls src="${url}"></video>`;
      }
    }

    $$('[data-dl-file]', container).forEach((b) =>
      b.addEventListener('click', () => downloadStoredFile(b.dataset.dlFile, b.dataset.dlName))
    );
  }

  function renderStudentMyExams() {
    const container = $('#student-my-exams-list');
    const list = state.data.attempts.filter(
      (a) => a.studentName === state.session.name && a.teacherCode === state.session.teacherCode
    );
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">لم تمتحن أي امتحان بعد.</div>';
      return;
    }
    container.innerHTML = list
      .map(
        (a) => `
      <div class="item-card">
        <div class="item-top">
          <div>
            <div class="item-title">🏆 ${escapeHtml(a.examName)}</div>
            <div class="item-meta">الدرجة: <strong>${a.earned} / ${a.maxScore}</strong> • ${a.date}</div>
          </div>
        </div>
        <div class="item-actions">
          <button class="btn btn-sm btn-gold" data-rev-att="${a.id}">🔍 مراجعة التصحيح</button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-rev-att]', container).forEach((b) => {
      b.addEventListener('click', () => {
        const att = list.find((x) => x.id === b.dataset.revAtt);
        if (att) openReviewModal(att);
      });
    });
  }

  function renderStudentDashboard() {
    $('#student-greeting').textContent = `أهلاً ${state.session.name}`;
    $('#student-teacher-badge').textContent = `كود المدرس: ${state.session.teacherCode}`;
    renderStudentNotes();
    renderStudentVideos();
    renderMahmoudList('student-mahmoud-list', false);
    renderStudentMyExams();
    mountSettings('student-settings-mount');
  }

  // --- Init ---
  applyPrefs();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
