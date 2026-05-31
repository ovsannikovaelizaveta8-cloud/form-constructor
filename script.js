let currentFormId = null;
let currentUser = null;
let currentUserRole = 'viewer';
let currentFormDocId = null;

document.addEventListener('DOMContentLoaded', function() {
    loadCurrentUser();
    loadTemplateFromStorage();
    initConstructor();
    initDragAndDrop();
    initTabs();
    initButtons();
    loadSavedForm();
    initSystemFieldsUpdater();
    applyRoleRestrictions();
    updateUIForRole();
});

// ========== FIREBASE ФУНКЦИИ ==========
async function saveToFirebase(formData) {
    const auth = window.firebaseAuth;
    const db = window.firebaseDb;
    const user = auth?.currentUser;
    
    if (!user) {
        console.log('Пользователь не авторизован, сохранение только в localStorage');
        return false;
    }
    
    try {
        const formWithMeta = {
            ...formData,
            userId: user.uid,
            userEmail: user.email,
            updatedAt: new Date().toISOString()
        };
        
        if (currentFormDocId) {
            const formRef = window.firebaseDoc(db, 'forms', currentFormDocId);
            await window.firebaseUpdateDoc(formRef, formWithMeta);
            console.log('Форма обновлена в Firebase');
        } else {
            const formsRef = window.firebaseCollection(db, 'forms');
            const docRef = await window.firebaseAddDoc(formsRef, formWithMeta);
            currentFormDocId = docRef.id;
            console.log('Форма сохранена в Firebase, ID:', docRef.id);
        }
        return true;
    } catch (error) {
        console.error('Ошибка сохранения в Firebase:', error);
        return false;
    }
}

async function loadFromFirebase() {
    const auth = window.firebaseAuth;
    const db = window.firebaseDb;
    const user = auth?.currentUser;
    
    if (!user) return null;
    
    try {
        const formsRef = window.firebaseCollection(db, 'forms');
        const q = window.firebaseQuery(
            formsRef,
            window.firebaseWhere('userId', '==', user.uid),
            window.firebaseOrderBy('updatedAt', 'desc')
        );
        const querySnapshot = await window.firebaseGetDocs(q);
        
        if (!querySnapshot.empty) {
            const latestForm = querySnapshot.docs[0];
            currentFormDocId = latestForm.id;
            return { id: latestForm.id, ...latestForm.data() };
        }
        return null;
    } catch (error) {
        console.error('Ошибка загрузки из Firebase:', error);
        return null;
    }
}

// ========== ЗАГРУЗКА ПОЛЬЗОВАТЕЛЯ ==========
async function loadCurrentUser() {
    const savedUser = localStorage.getItem('form_user') || sessionStorage.getItem('form_user_temp');
    const auth = window.firebaseAuth;
    const firebaseUser = auth?.currentUser;
    
    if (firebaseUser) {
        currentUser = {
            email: firebaseUser.email,
            role: getUserRoleByEmail(firebaseUser.email),
            name: firebaseUser.email.split('@')[0],
            uid: firebaseUser.uid
        };
        currentUserRole = currentUser.role;
        localStorage.setItem('form_user', JSON.stringify(currentUser));
    } else if (savedUser) {
        try {
            currentUser = JSON.parse(savedUser);
            currentUserRole = currentUser.role || 'viewer';
        } catch(e) {
            currentUser = { email: savedUser, role: 'viewer', name: savedUser.split('@')[0] };
            currentUserRole = 'viewer';
        }
    } else {
        currentUser = { email: 'guest', role: 'viewer', name: 'Гость' };
        currentUserRole = 'viewer';
    }
}

function getUserRoleByEmail(email) {
    if (email === 'admin@form.ru') return 'admin';
    if (email === 'editor@form.ru') return 'editor';
    return 'viewer';
}

function getRoleName(role) {
    const names = { admin: 'Администратор', editor: 'Редактор', viewer: 'Только просмотр' };
    return names[role] || role;
}

function applyRoleRestrictions() {
    const isEditable = currentUserRole !== 'viewer';
    const canPublish = currentUserRole === 'admin' || currentUserRole === 'editor';
    
    const editButtons = ['saveBtn', 'clearCanvasBtn', 'testDataBtn'];
    editButtons.forEach(btnId => {
        const btn = document.getElementById(btnId);
        if (btn) {
            btn.disabled = !isEditable;
            btn.style.opacity = isEditable ? '1' : '0.5';
            btn.style.cursor = isEditable ? 'pointer' : 'not-allowed';
        }
    });
    
    const publishBtn = document.getElementById('publishBtn');
    if (publishBtn) {
        publishBtn.disabled = !canPublish;
        publishBtn.style.opacity = canPublish ? '1' : '0.5';
        publishBtn.style.cursor = canPublish ? 'pointer' : 'not-allowed';
    }
    
    const draggableItems = document.querySelectorAll('.field-item[draggable="true"]');
    draggableItems.forEach(item => {
        item.draggable = isEditable;
        item.style.opacity = isEditable ? '1' : '0.5';
        item.style.cursor = isEditable ? 'grab' : 'default';
    });
    
    if (currentUserRole === 'viewer') {
        document.querySelectorAll('.field-delete-btn').forEach(btn => btn.style.display = 'none');
        document.querySelectorAll('.field-badge').forEach(field => field.style.cursor = 'default');
    } else {
        document.querySelectorAll('.field-delete-btn').forEach(btn => btn.style.display = 'inline-flex');
    }
}

function updateUIForRole() {
    const toolbar = document.querySelector('.toolbar');
    if (toolbar && !document.querySelector('.user-role-badge')) {
        const roleBadge = document.createElement('div');
        roleBadge.className = 'user-role-badge';
        roleBadge.style.cssText = `
            margin-left: auto;
            margin-right: 20px;
            padding: 6px 14px;
            background: ${currentUserRole === 'admin' ? '#6b1a1a' : currentUserRole === 'editor' ? '#8d6b5a' : '#d4c5b5'};
            color: ${currentUserRole === 'admin' ? '#faf0e6' : currentUserRole === 'editor' ? '#faf0e6' : '#6b1a1a'};
            border-radius: 20px;
            font-size: 12px;
            font-weight: 600;
        `;
        roleBadge.textContent = `${getRoleName(currentUserRole)} | ${currentUser.name || currentUser.email.split('@')[0]}`;
        
        const toolbarActions = document.querySelector('.toolbar-actions');
        if (toolbarActions) {
            toolbar.insertBefore(roleBadge, toolbarActions);
        }
    }
}

function initConstructor() {
    document.addEventListener('click', function(e) {
        const field = e.target.closest('.field-badge');
        if (field) {
            e.stopPropagation();
            document.querySelectorAll('.field-badge').forEach(f => f.classList.remove('selected'));
            field.classList.add('selected');
            if (currentUserRole !== 'viewer') {
                updateProperties(field);
            }
        } else if (e.target.closest('#documentPage') && !e.target.closest('.field-badge')) {
            document.querySelectorAll('.field-badge').forEach(f => f.classList.remove('selected'));
            showEmptyProperties();
        }
    });
}

function showEmptyProperties() {
    const panel = document.getElementById('propertiesPanel');
    if (panel) {
        panel.innerHTML = `
            <div class="property-group">
                <label>Выберите поле</label>
                <p style="color:#94a3b8; font-size:13px; margin-top:8px;">Нажмите на поле, чтобы настроить</p>
            </div>
        `;
    }
}

function updateProperties(field) {
    const panel = document.getElementById('propertiesPanel');
    if (!panel) return;

    const type = field.dataset.field;
    const label = field.dataset.label || '';
    const value = field.querySelector('.field-value')?.textContent.replace(/[\[\]]/g, '') || '';

    panel.innerHTML = `
        <div class="property-group">
            <label>Тип</label>
            <input type="text" value="${getTypeName(type)}" readonly style="background:#f1f5f9;">
        </div>
        <div class="property-group">
            <label>Название</label>
            <input type="text" id="propLabel" value="${escapeHtml(label)}">
        </div>
        <div class="property-group">
            <label>Значение</label>
            <input type="text" id="propValue" value="${escapeHtml(value)}">
        </div>
        <div class="property-group">
            <label>Размер (px)</label>
            <input type="number" id="propFontSize" value="${parseInt(field.style.fontSize) || 13}" min="8" max="32">
        </div>
    `;

    if (currentUserRole !== 'viewer') {
        document.getElementById('propLabel')?.addEventListener('input', function(e) {
            field.dataset.label = e.target.value;
            const labelSpan = field.querySelector('.field-label');
            if (labelSpan) labelSpan.textContent = e.target.value;
            autoSave();
        });

        document.getElementById('propValue')?.addEventListener('input', function(e) {
            const valueSpan = field.querySelector('.field-value');
            if (valueSpan) {
                valueSpan.textContent = `[${e.target.value}]`;
            }
            autoSave();
        });

        document.getElementById('propFontSize')?.addEventListener('input', function(e) {
            field.style.fontSize = e.target.value + 'px';
            autoSave();
        });
    }
}

function getTypeName(type) {
    const names = {
        'text': 'Текстовая строка', 'number': 'Число (₽)', 'date': 'Дата',
        'table': 'Таблица', 'barcode': 'QR/Штрихкод', 'phone': 'Телефон',
        'email': 'Email', 'current-date': 'Текущая дата', 'doc-number': 'Номер документа',
        'current-user': 'Пользователь', 'current-time': 'Время', 'ip-address': 'IP адрес',
        'signature': 'ЭЦП', 'formula-sum': 'Автосумма', 'formula': 'Формула',
        'condition': 'Условие', 'total': 'Итого', 'vat': 'НДС 20%'
    };
    return names[type] || type;
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

function initDragAndDrop() {
    if (currentUserRole === 'viewer') return;
    
    const items = document.querySelectorAll('.field-item[draggable="true"]');
    const page = document.getElementById('documentPage');

    items.forEach(item => {
        item.addEventListener('dragstart', function(e) {
            e.dataTransfer.setData('text/plain', JSON.stringify({
                type: this.dataset.type,
                label: this.dataset.label
            }));
            this.style.opacity = '0.5';
        });
        item.addEventListener('dragend', function() {
            this.style.opacity = '1';
        });
    });

    if (page) {
        page.addEventListener('dragover', function(e) {
            e.preventDefault();
        });
        
        page.addEventListener('drop', function(e) {
            e.preventDefault();
            const data = JSON.parse(e.dataTransfer.getData('text/plain'));
            const rect = page.getBoundingClientRect();
            const scrollTop = page.parentElement.scrollTop;
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top + scrollTop;
            createField(data.type, x, y, data.label);
            autoSave();
        });
    }
}

function createField(type, x, y, customLabel) {
    if (currentUserRole === 'viewer') return;
    
    const types = {
        text: { label: 'Текст', placeholder: 'Введите текст' },
        number: { label: 'Сумма', placeholder: '0 ₽' },
        date: { label: 'Дата', placeholder: 'ДД.ММ.ГГГГ' },
        phone: { label: 'Телефон', placeholder: '+7 (___) ___-__-__' },
        email: { label: 'Email', placeholder: 'example@mail.ru' },
        barcode: { label: 'QR-код', placeholder: 'Данные для QR' },
        table: { label: 'Таблица', placeholder: 'Таблица' },
        'current-date': { label: 'Текущая дата', placeholder: new Date().toLocaleDateString('ru-RU') },
        'doc-number': { label: 'Номер документа', placeholder: '001' },
        'current-user': { label: 'Пользователь', placeholder: getUserName() },
        'current-time': { label: 'Время', placeholder: new Date().toLocaleTimeString('ru-RU') },
        'ip-address': { label: 'IP адрес', placeholder: '192.168.1.1' },
        signature: { label: 'ЭЦП', placeholder: 'Подпись' },
        'formula-sum': { label: 'Автосумма', placeholder: '0 ₽' },
        formula: { label: 'Формула', placeholder: '= расчёт' },
        condition: { label: 'Условие', placeholder: 'Если ...' },
        total: { label: 'Итого', placeholder: '0 ₽' },
        vat: { label: 'НДС 20%', placeholder: '0 ₽' }
    };

    const cfg = types[type] || types.text;
    const label = customLabel || cfg.label;
    const placeholder = cfg.placeholder;

    const field = document.createElement('div');
    field.className = 'field-badge';
    field.dataset.field = type;
    field.dataset.label = label;
    field.style.position = 'absolute';
    field.style.cursor = 'move';

    const maxX = 520, maxY = 780;
    const left = Math.max(10, Math.min(x - 60, maxX));
    const top = Math.max(10, Math.min(y - 20, maxY));

    field.style.left = left + 'px';
    field.style.top = top + 'px';

    if (type === 'table') {
        field.innerHTML = `
            <div style="background:#fff; border:1px solid #e8dcd0; border-radius:8px; overflow-x:auto;">
                <table class="field-table" style="border-collapse:collapse; width:100%; min-width:300px;">
                    <thead>
                        <tr><th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Наименование</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Кол-во</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Цена</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Сумма</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="text" style="width:100%; border:none;" placeholder="Товар"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" value="1"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" placeholder="0"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;">0 ₽</td>
                        </tr>
                    </tbody>
                </table>
                <button class="add-row-btn" style="margin:8px; padding:4px 12px; background:#f5ede4; border:1px solid #e8dcd0; border-radius:4px; cursor:pointer;">+ Добавить строку</button>
            </div>
            <button class="field-delete-btn" style="position:absolute; top:-8px; right:-8px; background:#6b1a1a; color:white; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; font-size:12px;">×</button>
        `;
        field.style.background = 'transparent';
        field.style.boxShadow = 'none';
        field.style.padding = '0';
        
        field.querySelector('.add-row-btn')?.addEventListener('click', function(e) {
            e.stopPropagation();
            const tbody = field.querySelector('tbody');
            const newRow = tbody.insertRow();
            newRow.innerHTML = `<td style="border:1px solid #e8dcd0; padding:8px;"><input type="text" style="width:100%; border:none;" placeholder="Товар"></td>
                <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" value="1"></td>
                <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" placeholder="0"></td>
                <td style="border:1px solid #e8dcd0; padding:8px;">0 ₽</td>`;
            autoSave();
        });
    } else {
        field.innerHTML = `
            <span class="field-label">${label}</span>
            <span class="field-value">[${placeholder}]</span>
            <button class="field-delete-btn" title="Удалить">×</button>
        `;
    }

    const page = document.getElementById('documentPage');
    page.appendChild(field);

    const hint = page.querySelector('.empty-canvas-hint');
    if (hint) hint.style.display = 'none';

    field.querySelector('.field-delete-btn')?.addEventListener('click', function(e) {
        e.stopPropagation();
        field.remove();
        if (page.querySelectorAll('.field-badge').length === 0 && hint) {
            hint.style.display = 'block';
        }
        showEmptyProperties();
        autoSave();
    });

    makeDraggable(field);
    
    document.querySelectorAll('.field-badge').forEach(f => f.classList.remove('selected'));
    field.classList.add('selected');
    updateProperties(field);
}

function makeDraggable(element) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    
    element.addEventListener('mousedown', dragMouseDown);
    
    function dragMouseDown(e) {
        if (currentUserRole === 'viewer') return;
        if (e.target.classList.contains('field-delete-btn')) return;
        if (e.target.closest('.add-row-btn')) return;
        if (e.target.tagName === 'INPUT') return;
        
        e.preventDefault();
        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDragElement;
        document.onmousemove = elementDrag;
        element.classList.add('dragging');
    }
    
    function elementDrag(e) {
        e.preventDefault();
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;
        
        let newTop = element.offsetTop - pos2;
        let newLeft = element.offsetLeft - pos1;
        
        newTop = Math.max(0, Math.min(newTop, 700));
        newLeft = Math.max(0, Math.min(newLeft, 500));
        
        element.style.top = newTop + 'px';
        element.style.left = newLeft + 'px';
    }
    
    function closeDragElement() {
        document.onmouseup = null;
        document.onmousemove = null;
        element.classList.remove('dragging');
        autoSave();
    }
}

function initTabs() {
    const tabs = document.querySelectorAll('.tab');
    const contents = document.querySelectorAll('.tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', function() {
            const target = this.dataset.tab;
            tabs.forEach(t => t.classList.remove('active'));
            this.classList.add('active');
            contents.forEach(c => c.classList.remove('active'));
            const active = document.querySelector(`.tab-content[data-tab="${target}"]`);
            if (active) active.classList.add('active');
        });
    });
}

function initButtons() {
    if (currentUserRole !== 'viewer') {
        document.getElementById('clearCanvasBtn')?.addEventListener('click', function() {
            const page = document.getElementById('documentPage');
            const fields = page.querySelectorAll('.field-badge');
            fields.forEach(f => f.remove());
            const hint = page.querySelector('.empty-canvas-hint');
            if (hint) hint.style.display = 'block';
            showEmptyProperties();
            autoSave();
            showNotification('Все поля очищены', 'info');
        });

        document.getElementById('testDataBtn')?.addEventListener('click', function() {
            const fields = document.querySelectorAll('.field-badge');
            const now = new Date();
            fields.forEach(field => {
                const valSpan = field.querySelector('.field-value');
                if (!valSpan) return;
                const type = field.dataset.field;
                switch(type) {
                    case 'text': valSpan.textContent = '[ООО "Ромашка"]'; break;
                    case 'number': valSpan.textContent = '[15 000 ₽]'; break;
                    case 'date': valSpan.textContent = `[${now.toLocaleDateString('ru-RU')}]`; break;
                    case 'phone': valSpan.textContent = '[+7 (999) 123-45-67]'; break;
                    case 'email': valSpan.textContent = '[info@company.ru]'; break;
                    case 'current-date': valSpan.textContent = `[${now.toLocaleDateString('ru-RU')}]`; break;
                    case 'current-time': valSpan.textContent = `[${now.toLocaleTimeString('ru-RU')}]`; break;
                    case 'doc-number': valSpan.textContent = '[001/2026]'; break;
                    case 'current-user': valSpan.textContent = `[${getUserName()}]`; break;
                    case 'ip-address': valSpan.textContent = '[192.168.1.100]'; break;
                    case 'formula-sum': valSpan.textContent = '[25 000 ₽]'; break;
                    case 'total': valSpan.textContent = '[Итого: 32 500 ₽]'; break;
                    case 'vat': valSpan.textContent = '[5 000 ₽]'; break;
                    default: valSpan.textContent = '[Тестовое значение]';
                }
            });
            autoSave();
            showNotification('Тестовые данные загружены', 'info');
        });

        document.getElementById('saveBtn')?.addEventListener('click', function() {
            saveForm();
        });
    }

    document.getElementById('previewBtn')?.addEventListener('click', function() {
        previewForm();
    });
    
    document.getElementById('publishBtn')?.addEventListener('click', function() {
        if (currentUserRole === 'admin' || currentUserRole === 'editor') {
            publishForm();
        } else {
            showNotification('Недостаточно прав для публикации', 'error');
        }
    });
    
    document.getElementById('exportPdfBtn')?.addEventListener('click', function() {
        exportToPDF();
    });
    
    document.getElementById('exportDocxBtn')?.addEventListener('click', function() {
        exportToDOCX();
    });
    
    document.getElementById('batchGenerateBtn')?.addEventListener('click', function() {
        openBatchModal();
    });
    
    const titleInput = document.getElementById('formTitleInput');
    if (titleInput) {
        titleInput.addEventListener('input', autoSave);
    }
    
    document.getElementById('cancelBatchBtn')?.addEventListener('click', closeBatchModal);
    document.getElementById('generateBatchBtn')?.addEventListener('click', generateBatchDocuments);
}

// ========== СОХРАНЕНИЕ ФОРМЫ (Firebase + localStorage) ==========
async function saveForm() {
    const page = document.getElementById('documentPage');
    const fields = [];
    document.querySelectorAll('.field-badge').forEach(field => {
        fields.push({
            type: field.dataset.field,
            label: field.dataset.label,
            left: field.style.left,
            top: field.style.top,
            fontSize: field.style.fontSize,
            value: field.querySelector('.field-value')?.textContent || ''
        });
    });
    
    const formData = {
        id: currentFormId || Date.now(),
        title: document.getElementById('formTitleInput')?.value || 'Без названия',
        fields: fields,
        createdBy: currentUser?.email || 'guest',
        createdAt: new Date().toISOString(),
        savedAt: new Date().toISOString()
    };
    
    if (!currentFormId) currentFormId = formData.id;
    
    // 1. Всегда сохраняем в localStorage
    const savedForms = JSON.parse(localStorage.getItem('form_constructor_forms') || '[]');
    const existingIndex = savedForms.findIndex(f => f.id === currentFormId);
    if (existingIndex >= 0) {
        savedForms[existingIndex] = formData;
    } else {
        savedForms.push(formData);
    }
    localStorage.setItem('form_constructor_forms', JSON.stringify(savedForms));
    localStorage.setItem('form_current', JSON.stringify(formData));
    
    // 2. Сохраняем в Firebase
    if (navigator.onLine && window.firebaseAuth?.currentUser) {
        const saved = await saveToFirebase(formData);
        if (saved) {
            showNotification('Сохранено в облаке и локально ✓', 'success');
        } else {
            showNotification('Сохранено локально', 'info');
        }
    } else if (!navigator.onLine) {
        showNotification('Сохранено локально (нет интернета)', 'info');
    } else {
        showNotification('Сохранено локально', 'info');
    }
}

// ========== ЗАГРУЗКА ФОРМЫ ==========
async function loadSavedForm() {
    // 1. Сначала загружаем из localStorage
    const localSaved = localStorage.getItem('form_current');
    if (localSaved && !localStorage.getItem('form_template_to_load')) {
        try {
            const formData = JSON.parse(localSaved);
            currentFormId = formData.id;
            document.getElementById('formTitleInput').value = formData.title;
            
            const page = document.getElementById('documentPage');
            const hint = page.querySelector('.empty-canvas-hint');
            
            formData.fields.forEach(fieldData => {
                const field = document.createElement('div');
                field.className = 'field-badge';
                field.dataset.field = fieldData.type;
                field.dataset.label = fieldData.label;
                field.style.position = 'absolute';
                field.style.left = fieldData.left;
                field.style.top = fieldData.top;
                if (fieldData.fontSize) field.style.fontSize = fieldData.fontSize;
                
                field.innerHTML = `
                    <span class="field-label">${fieldData.label}</span>
                    <span class="field-value">${fieldData.value || '[Значение]'}</span>
                    <button class="field-delete-btn">×</button>
                `;
                
                page.appendChild(field);
                makeDraggable(field);
                
                field.querySelector('.field-delete-btn').addEventListener('click', function(e) {
                    e.stopPropagation();
                    field.remove();
                    if (page.querySelectorAll('.field-badge').length === 0 && hint) {
                        hint.style.display = 'block';
                    }
                    autoSave();
                });
            });
            
            if (hint && formData.fields.length > 0) hint.style.display = 'none';
        } catch(e) { console.error('Ошибка загрузки формы из localStorage:', e); }
    }
    
    // 2. Потом загружаем из Firebase
    if (navigator.onLine && window.firebaseAuth?.currentUser) {
        const cloudForm = await loadFromFirebase();
        if (cloudForm && cloudForm.id !== currentFormId) {
            currentFormId = cloudForm.id;
            currentFormDocId = cloudForm.id;
            document.getElementById('formTitleInput').value = cloudForm.title;
            
            const page = document.getElementById('documentPage');
            const fields = page.querySelectorAll('.field-badge');
            fields.forEach(f => f.remove());
            
            cloudForm.fields.forEach(fieldData => {
                const field = document.createElement('div');
                field.className = 'field-badge';
                field.dataset.field = fieldData.type;
                field.dataset.label = fieldData.label;
                field.style.position = 'absolute';
                field.style.left = fieldData.left;
                field.style.top = fieldData.top;
                if (fieldData.fontSize) field.style.fontSize = fieldData.fontSize;
                
                field.innerHTML = `
                    <span class="field-label">${fieldData.label}</span>
                    <span class="field-value">${fieldData.value || '[Значение]'}</span>
                    <button class="field-delete-btn">×</button>
                `;
                
                page.appendChild(field);
                makeDraggable(field);
                
                field.querySelector('.field-delete-btn').addEventListener('click', function(e) {
                    e.stopPropagation();
                    field.remove();
                    autoSave();
                });
            });
            
            const hint = page.querySelector('.empty-canvas-hint');
            if (hint && cloudForm.fields.length > 0) hint.style.display = 'none';
            
            localStorage.setItem('form_current', JSON.stringify(cloudForm));
            showNotification('Загружена облачная версия формы', 'info');
        }
    }
}

function autoSave() {
    if (currentUserRole !== 'viewer') saveForm();
}

function getUserName() {
    if (currentUser) {
        return currentUser.name || currentUser.email?.split('@')[0] || 'Гость';
    }
    return 'Гость';
}

// ========== ЗАГРУЗКА ШАБЛОНОВ ==========
function loadTemplateFromStorage() {
    const templateToLoad = localStorage.getItem('form_template_to_load');
    if (!templateToLoad) return false;
    
    localStorage.removeItem('form_template_to_load');
    
    const templates = {
        invoice: {
            title: 'Счет на оплату',
            fields: [
                { type: 'text', label: 'Покупатель', left: '100px', top: '100px', value: '[ООО "Ромашка"]' },
                { type: 'text', label: 'ИНН покупателя', left: '100px', top: '150px', value: '[7701234567]' },
                { type: 'text', label: 'Назначение платежа', left: '100px', top: '200px', value: '[За услуги по договору]' },
                { type: 'number', label: 'Сумма', left: '100px', top: '250px', value: '[15 000 ₽]' },
                { type: 'current-date', label: 'Дата счета', left: '100px', top: '300px', value: '[]' },
                { type: 'doc-number', label: 'Номер счета', left: '100px', top: '350px', value: '[001]' }
            ]
        },
        act: {
            title: 'Акт выполненных работ',
            fields: [
                { type: 'text', label: 'Заказчик', left: '100px', top: '100px', value: '[ООО "Ромашка"]' },
                { type: 'text', label: 'Исполнитель', left: '100px', top: '150px', value: '[ИП Иванов]' },
                { type: 'date', label: 'Период работ с', left: '100px', top: '200px', value: '[01.12.2026]' },
                { type: 'date', label: 'Период работ по', left: '400px', top: '200px', value: '[31.12.2026]' },
                { type: 'number', label: 'Сумма', left: '100px', top: '250px', value: '[25 000 ₽]' },
                { type: 'table', label: 'Перечень работ', left: '100px', top: '300px', value: '[]' },
                { type: 'signature', label: 'Подпись заказчика', left: '100px', top: '550px', value: '[____________]' },
                { type: 'signature', label: 'Подпись исполнителя', left: '400px', top: '550px', value: '[____________]' }
            ]
        },
        offer: {
            title: 'Договор публичной оферты',
            fields: [
                { type: 'text', label: 'Название компании', left: '100px', top: '100px', value: '[ООО "Форм"]' },
                { type: 'text', label: 'Юридический адрес', left: '100px', top: '150px', value: '[г. Москва, ул. Примерная, д.1]' },
                { type: 'text', label: 'ИНН/КПП', left: '100px', top: '200px', value: '[7701234567/770101001]' },
                { type: 'email', label: 'Email для связи', left: '100px', top: '250px', value: '[info@form.ru]' },
                { type: 'phone', label: 'Телефон', left: '100px', top: '300px', value: '[+7 (495) 123-45-67]' },
                { type: 'current-date', label: 'Дата оферты', left: '100px', top: '350px', value: '[]' },
                { type: 'signature', label: 'Электронная подпись', left: '100px', top: '400px', value: '[Подписано ЭЦП]' }
            ]
        }
    };
    
    const template = templates[templateToLoad];
    if (!template) return false;
    
    const page = document.getElementById('documentPage');
    const fields = page.querySelectorAll('.field-badge');
    fields.forEach(f => f.remove());
    
    const titleInput = document.getElementById('formTitleInput');
    if (titleInput) titleInput.value = template.title;
    
    template.fields.forEach(fieldData => {
        const field = document.createElement('div');
        field.className = 'field-badge';
        field.dataset.field = fieldData.type;
        field.dataset.label = fieldData.label;
        field.style.position = 'absolute';
        field.style.left = fieldData.left;
        field.style.top = fieldData.top;
        
        if (fieldData.type === 'table') {
            field.innerHTML = `
                <div style="background:#fff; border:1px solid #e8dcd0; border-radius:8px; overflow-x:auto;">
                    <table class="field-table" style="border-collapse:collapse; width:100%; min-width:300px;">
                        <thead>
                            <tr><th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Наименование</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Кол-во</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Цена</th>
                            <th style="border:1px solid #e8dcd0; padding:8px; background:#faf3ea;">Сумма</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="text" style="width:100%; border:none;" placeholder="Товар"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" value="1"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" placeholder="0"></td>
                            <td style="border:1px solid #e8dcd0; padding:8px;">0 ₽</td>
                        </tr>
                    </tbody>
                </table>
                <button class="add-row-btn" style="margin:8px; padding:4px 12px; background:#f5ede4; border:1px solid #e8dcd0; border-radius:4px; cursor:pointer;">+ Добавить строку</button>
            </div>
            <button class="field-delete-btn" style="position:absolute; top:-8px; right:-8px; background:#6b1a1a; color:white; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; font-size:12px;">×</button>
        `;
            field.style.background = 'transparent';
            field.style.boxShadow = 'none';
            field.style.padding = '0';
            
            field.querySelector('.add-row-btn')?.addEventListener('click', function(e) {
                e.stopPropagation();
                const tbody = field.querySelector('tbody');
                const newRow = tbody.insertRow();
                newRow.innerHTML = `<td style="border:1px solid #e8dcd0; padding:8px;"><input type="text" style="width:100%; border:none;" placeholder="Товар">\n</td>
                    <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" value="1">\n</td>
                    <td style="border:1px solid #e8dcd0; padding:8px;"><input type="number" style="width:100%; border:none;" placeholder="0">\n</td>
                    <td style="border:1px solid #e8dcd0; padding:8px;">0 ₽\n</td>`;
                autoSave();
            });
        } else {
            field.innerHTML = `
                <span class="field-label">${fieldData.label}</span>
                <span class="field-value">${fieldData.value || '[Значение]'}</span>
                <button class="field-delete-btn" title="Удалить">×</button>
            `;
        }
        
        page.appendChild(field);
        makeDraggable(field);
        
        field.querySelector('.field-delete-btn')?.addEventListener('click', function(e) {
            e.stopPropagation();
            field.remove();
            const hint = page.querySelector('.empty-canvas-hint');
            if (page.querySelectorAll('.field-badge').length === 0 && hint) {
                hint.style.display = 'block';
            }
            autoSave();
        });
    });
    
    const hint = page.querySelector('.empty-canvas-hint');
    if (hint) hint.style.display = 'none';
    
    autoSave();
    showNotification(`Шаблон "${template.title}" загружен!`, 'success');
    return true;
}

// ========== ЭКСПОРТ В PDF ==========
async function exportToPDF() {
    showNotification('Подготовка PDF...', 'info');
    
    const page = document.getElementById('documentPage');
    const originalOverflow = page.style.overflow;
    page.style.overflow = 'visible';
    
    const opt = {
        margin: [0.5, 0.5, 0.5, 0.5],
        filename: `${document.getElementById('formTitleInput')?.value || 'документ'}_${new Date().toISOString().slice(0,19)}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, letterRendering: true },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
    };
    
    try {
        await html2pdf().set(opt).from(page).save();
        showNotification('PDF успешно сохранён!', 'success');
    } catch (error) {
        showNotification('Ошибка при создании PDF', 'error');
    } finally {
        page.style.overflow = originalOverflow;
    }
}

// ========== ЭКСПОРТ В DOCX ==========
function exportToDOCX() {
    showNotification('Подготовка DOCX...', 'info');
    
    const title = document.getElementById('formTitleInput')?.value || 'документ';
    const fields = [];
    document.querySelectorAll('.field-badge').forEach(field => {
        fields.push({
            label: field.dataset.label,
            value: field.querySelector('.field-value')?.textContent.replace(/[\[\]]/g, '') || ''
        });
    });
    
    let htmlContent = `
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${title}</title>
            <style>
                body { font-family: 'Times New Roman', serif; margin: 40px; }
                h1 { color: #6b1a1a; }
                .field { margin: 15px 0; }
                .label { font-weight: bold; }
            </style>
        </head>
        <body>
            <h1>${title}</h1>
            ${fields.map(f => `<div class="field"><span class="label">${escapeHtml(f.label)}:</span> ${escapeHtml(f.value)}</div>`).join('')}
            <p style="margin-top: 50px; font-size: 12px; color: #666;">Создано в Form — ${new Date().toLocaleString('ru-RU')}</p>
            <p style="font-size: 10px; color: #999;">Пользователь: ${currentUser.email} | Роль: ${getRoleName(currentUserRole)}</p>
        </body>
        </html>
    `;
    
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    saveAs(blob, `${title}_${new Date().toISOString().slice(0,19)}.doc`);
    showNotification('DOCX успешно сохранён!', 'success');
}

// ========== ПАКЕТНАЯ ГЕНЕРАЦИЯ ==========
function openBatchModal() {
    const modal = document.getElementById('batchModal');
    if (modal) modal.style.display = 'flex';
}

function closeBatchModal() {
    const modal = document.getElementById('batchModal');
    if (modal) modal.style.display = 'none';
    document.getElementById('csvFileInput').value = '';
    document.getElementById('batchProgress').style.display = 'none';
}

function generateBatchDocuments() {
    const fileInput = document.getElementById('csvFileInput');
    if (!fileInput.files[0]) {
        showNotification('Выберите CSV файл', 'error');
        return;
    }
    
    const file = fileInput.files[0];
    const reader = new FileReader();
    
    reader.onload = function(e) {
        const csvContent = e.target.result;
        const rows = parseCSV(csvContent);
        if (rows.length < 2) {
            showNotification('CSV должен содержать заголовки и данные', 'error');
            return;
        }
        
        const headers = rows[0];
        const dataRows = rows.slice(1);
        
        document.getElementById('batchProgress').style.display = 'block';
        const progressBar = document.querySelector('#batchProgress .progress-bar');
        const progressText = document.getElementById('progressText');
        
        const zip = new JSZip();
        let completed = 0;
        
        dataRows.forEach((row, index) => {
            const fieldValues = {};
            headers.forEach((header, i) => {
                fieldValues[header.trim()] = row[i] || '';
            });
            
            const docHtml = generateDocumentFromData(fieldValues);
            zip.file(`document_${index + 1}.html`, docHtml);
            
            completed++;
            const percent = (completed / dataRows.length) * 100;
            if (progressBar) progressBar.style.width = percent + '%';
            if (progressText) progressText.textContent = `Сгенерировано ${completed} из ${dataRows.length}`;
        });
        
        zip.generateAsync({ type: 'blob' }).then(function(content) {
            saveAs(content, `documents_${new Date().toISOString().slice(0,19)}.zip`);
            showNotification(`Создано ${dataRows.length} документов!`, 'success');
            closeBatchModal();
        });
    };
    
    reader.readAsText(file, 'UTF-8');
}

function parseCSV(content) {
    const rows = [];
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
        if (line.trim()) {
            const row = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
            rows.push(row.map(cell => cell.replace(/^"|"$/g, '').trim()));
        }
    }
    return rows;
}

function generateDocumentFromData(fieldValues) {
    const title = document.getElementById('formTitleInput')?.value || 'Документ';
    let html = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="UTF-8"><title>${title}</title>
        <style>body{font-family:Arial;margin:40px;} h1{color:#6b1a1a;}</style></head>
        <body>
        <h1>${title}</h1>
    `;
    
    document.querySelectorAll('.field-badge').forEach(field => {
        const label = field.dataset.label;
        let value = field.querySelector('.field-value')?.textContent.replace(/[\[\]]/g, '') || '';
        
        for (const [key, val] of Object.entries(fieldValues)) {
            if (label.toLowerCase().includes(key.toLowerCase()) || key.toLowerCase().includes(label.toLowerCase())) {
                value = val;
                break;
            }
        }
        
        html += `<div><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</div>`;
    });
    
    html += `<p style="margin-top:50px;">Создано в Form — ${new Date().toLocaleString('ru-RU')}</p></body></html>`;
    return html;
}

// ========== СИСТЕМНЫЕ ПОЛЯ ==========
function initSystemFieldsUpdater() {
    setInterval(() => {
        document.querySelectorAll('.field-badge[data-field="current-date"], .field-badge[data-field="current-time"]').forEach(field => {
            const valSpan = field.querySelector('.field-value');
            if (valSpan && field.dataset.field === 'current-date') {
                valSpan.textContent = `[${new Date().toLocaleDateString('ru-RU')}]`;
            } else if (valSpan && field.dataset.field === 'current-time') {
                valSpan.textContent = `[${new Date().toLocaleTimeString('ru-RU')}]`;
            }
        });
        
        document.querySelectorAll('.field-badge[data-field="current-user"]').forEach(field => {
            const valSpan = field.querySelector('.field-value');
            if (valSpan) {
                valSpan.textContent = `[${getUserName()}]`;
            }
        });
    }, 1000);
}

// ========== ПРЕДПРОСМОТР ==========
function previewForm() {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.8);z-index:2000;display:flex;align-items:center;justify-content:center;';
    
    const content = document.createElement('div');
    content.style.cssText = 'background:#fffaf5;border-radius:16px;width:90%;max-width:700px;max-height:90%;overflow:auto;padding:24px;';
    
    const title = document.getElementById('formTitleInput')?.value || 'Предпросмотр формы';
    const fieldsHtml = [];
    document.querySelectorAll('.field-badge').forEach(field => {
        const label = field.dataset.label;
        const value = field.querySelector('.field-value')?.textContent.replace(/[\[\]]/g, '') || '';
        fieldsHtml.push(`<div style="margin:12px 0; padding:8px; border-bottom:1px solid #e8dcd0;"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</div>`);
    });
    
    content.innerHTML = `
        <h2 style="color:#6b1a1a; margin-bottom:20px;">${escapeHtml(title)}</h2>
        ${fieldsHtml.length ? fieldsHtml.join('') : '<p>Нет полей для отображения</p>'}
        <p style="margin-top:20px; font-size:12px; color:#8d6b5a;">Пользователь: ${currentUser.email} | ${getRoleName(currentUserRole)}</p>
        <button id="closePreview" style="margin-top:20px; padding:10px 20px; background:#6b1a1a; color:white; border:none; border-radius:8px; cursor:pointer;">Закрыть</button>
    `;
    
    modal.appendChild(content);
    document.body.appendChild(modal);
    
    document.getElementById('closePreview').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
}

// ========== ПУБЛИКАЦИЯ ==========
function publishForm() {
    if (currentUserRole !== 'admin' && currentUserRole !== 'editor') {
        showNotification('Недостаточно прав для публикации', 'error');
        return;
    }
    
    const title = document.getElementById('formTitleInput')?.value || 'Без названия';
    const formId = currentFormId || Date.now();
    const shareUrl = `${window.location.origin}${window.location.pathname}?form=${formId}`;
    
    showNotification(`Форма опубликована! Ссылка: ${shareUrl}`, 'success');
    navigator.clipboard.writeText(shareUrl).then(() => {
        showNotification('Ссылка скопирована в буфер обмена!', 'info');
    });
}

// ========== УВЕДОМЛЕНИЯ ==========
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    let bgColor = '#6b1a1a';
    if (type === 'success') bgColor = '#4a6e3a';
    if (type === 'error') bgColor = '#8b2c2c';
    
    notification.style.cssText = `
        position:fixed; bottom:20px; right:20px; padding:12px 24px;
        background:${bgColor}; color:white; border-radius:8px; z-index:3000;
        animation: fadeInUp 0.3s ease; cursor:pointer; font-size:14px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    `;
    notification.textContent = message;
    document.body.appendChild(notification);
    setTimeout(() => notification.remove(), 3000);
    notification.onclick = () => notification.remove();
}

// ========== ДОБАВЛЕНИЕ JSZIP ==========
const jsZipScript = document.createElement('script');
jsZipScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
document.head.appendChild(jsZipScript);