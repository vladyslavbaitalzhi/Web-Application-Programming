// Обрано Vue 3 через просте підключення одним CDN-скриптом без Babel та зручну підтримку обчислюваних властивостей (computed).
console.log('app.js підключено');

const MAX_NOTE_LENGTH = 200;

// Ключі для localStorage та параметри IndexedDB (Варіант 3)
const STORAGE_KEY = 'moodEntries';
const MIGRATED_KEY = 'moodEntriesMigrated';
const SEEDED_KEY = 'moodEntriesSeeded';
const DB_NAME = 'MoodTrackerDB';
const DB_VERSION = 1;
const STORE_NAME = 'moodEntries';

// Адреса локального ендпоінта Node.js-сервера з демо-записами настрою
const API_URL = '/api/mood-entries';

// ==================== РОБОТА З LOCALSTORAGE ====================

// Збереження масиву записів у localStorage у форматі JSON
function saveToLocalStorage(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

// Зчитування записів із localStorage із захистом від пошкодженого JSON
function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (error) {
        console.error('Пошкоджені дані в localStorage:', error);
        return [];
    }
}

// ==================== РОБОТА З INDEXEDDB ====================

// Відкриття бази даних IndexedDB та створення сховища moodEntries при першому запуску
function openDB() {
    return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('IndexedDB не підтримується цим браузером'));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, {
                    keyPath: 'id',
                    autoIncrement: true
                });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Додавання нового запису настрою в IndexedDB (id генерується автоматично)
async function addItem(item) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Оновлення наявного запису настрою в IndexedDB за його id
async function updateItem(item) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Отримання всіх записів настрою з IndexedDB
async function getAllItems() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Видалення запису настрою з IndexedDB за його id
async function deleteItem(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

// Одноразова міграція раніше збережених даних із localStorage в IndexedDB
async function migrateFromLocalStorage() {
    if (localStorage.getItem(MIGRATED_KEY) === 'true') {
        return;
    }

    const existingItems = await getAllItems();
    const localItems = loadFromLocalStorage();

    if (existingItems.length === 0 && localItems.length > 0) {
        for (const item of localItems) {
            await addItem({
                date: item.date,
                mood: Number(item.mood),
                note: item.note || ''
            });
        }
        localStorage.setItem(MIGRATED_KEY, 'true');
    }
}

// ==================== ДЕМО-ЗАПИСИ З ЛОКАЛЬНОГО СЕРВЕРА ====================

// Отримання демо-записів настрою з локального сервера (fetch + async/await + response.ok)
async function fetchDemoEntries() {
    const response = await fetch(API_URL);
    if (!response.ok) {
        throw new Error(`Помилка сервера: ${response.status}`);
    }
    return response.json();
}

// Одноразове завантаження демо-записів в IndexedDB при першому запуску, якщо сховище порожнє
async function seedFromServer() {
    if (localStorage.getItem(SEEDED_KEY) === 'true') {
        return;
    }

    const existingItems = await getAllItems();
    if (existingItems.length === 0) {
        const demoEntries = await fetchDemoEntries();
        for (const entry of demoEntries) {
            await addItem({
                date: entry.date,
                mood: Number(entry.mood),
                note: entry.note || ''
            });
        }
    }
    localStorage.setItem(SEEDED_KEY, 'true');
}

// ==================== ГРАФІК НАСТРОЮ НА CANVAS ====================

// Кількість останніх записів, що відображаються на графіку, та тривалість анімації (мс)
const CHART_MAX_POINTS = 7;
const CHART_DURATION = 800;

// Відступи від країв полотна до області графіка
const CHART_PADDING = { top: 20, right: 24, bottom: 40, left: 40 };

// Кольори графіка (збігаються з палітрою у css/style.css)
const CHART_COLOR_LINE = '#2b5d7a';
const CHART_COLOR_GRID = '#d0d7de';
const CHART_COLOR_TEXT = '#57606a';

// Стан графіка: полотно, 2D-контекст та ідентифікатор поточного кадру requestAnimationFrame
let chartCanvas = null;
let chartCtx = null;
let chartFrameId = null;

// Отримання полотна та 2D-контексту після створення DOM
function initChart() {
    chartCanvas = document.querySelector('#mood-chart');
    chartCtx = chartCanvas.getContext('2d');
}

// Підготовка даних для графіка: останні N записів з масиву entries у хронологічному порядку
function getChartData(entries) {
    return [...entries]
        .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
        .slice(-CHART_MAX_POINTS)
        .map((entry) => ({ date: entry.date, mood: entry.mood }));
}

// Перетворення дати РРРР-ММ-ДД у короткий підпис ДД.ММ
function formatChartDate(dateString) {
    const [, month, day] = dateString.split('-');
    return `${day}.${month}`;
}

// Малювання одного кадру: сітка шкали 1-5, підписи та ламана лінія до позиції progress (від 0 до 1)
function drawChart(points, progress) {
    const width = chartCanvas.width;
    const height = chartCanvas.height;
    const plotWidth = width - CHART_PADDING.left - CHART_PADDING.right;
    const plotHeight = height - CHART_PADDING.top - CHART_PADDING.bottom;

    // Очищення попереднього кадру, інакше нові фігури накладаються на старі
    chartCtx.clearRect(0, 0, width, height);

    // Горизонтальні лінії сітки та підписи значень настрою 1-5
    chartCtx.font = '12px system-ui, sans-serif';
    chartCtx.lineWidth = 1;
    chartCtx.strokeStyle = CHART_COLOR_GRID;
    chartCtx.fillStyle = CHART_COLOR_TEXT;
    chartCtx.textAlign = 'right';
    chartCtx.textBaseline = 'middle';
    for (let value = 1; value <= 5; value++) {
        const y = CHART_PADDING.top + ((5 - value) / 4) * plotHeight;
        chartCtx.beginPath();
        chartCtx.moveTo(CHART_PADDING.left, y);
        chartCtx.lineTo(width - CHART_PADDING.right, y);
        chartCtx.stroke();
        chartCtx.fillText(String(value), CHART_PADDING.left - 10, y);
    }

    // Якщо записів немає, виводиться повідомлення замість графіка
    if (points.length === 0) {
        chartCtx.textAlign = 'center';
        chartCtx.fillText('Немає записів для побудови графіка', width / 2, height / 2 + 30);
        return;
    }

    // Координати точок за значеннями настрою (x - рівномірно за порядком, y - за оцінкою 1-5)
    const coords = points.map((point, index) => ({
        x: points.length === 1
            ? CHART_PADDING.left + plotWidth / 2
            : CHART_PADDING.left + (index / (points.length - 1)) * plotWidth,
        y: CHART_PADDING.top + ((5 - point.mood) / 4) * plotHeight
    }));

    // Підписи дат під віссю X
    chartCtx.textAlign = 'center';
    chartCtx.textBaseline = 'top';
    chartCtx.fillStyle = CHART_COLOR_TEXT;
    points.forEach((point, index) => {
        chartCtx.fillText(formatChartDate(point.date), coords[index].x, height - CHART_PADDING.bottom + 12);
    });

    // Скільки відрізків ламаної вже намальовано на цьому кадрі
    const visibleLength = progress * (points.length - 1);
    const fullSegments = Math.floor(visibleLength);
    const partial = visibleLength - fullSegments;

    // Ламана лінія по точках: повні відрізки та частково намальований останній
    chartCtx.save();
    chartCtx.strokeStyle = CHART_COLOR_LINE;
    chartCtx.lineWidth = 3;
    chartCtx.lineJoin = 'round';
    chartCtx.lineCap = 'round';
    chartCtx.beginPath();
    chartCtx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i <= fullSegments && i < coords.length; i++) {
        chartCtx.lineTo(coords[i].x, coords[i].y);
    }
    if (fullSegments < coords.length - 1) {
        const from = coords[fullSegments];
        const to = coords[fullSegments + 1];
        chartCtx.lineTo(from.x + (to.x - from.x) * partial, from.y + (to.y - from.y) * partial);
    }
    chartCtx.stroke();
    chartCtx.restore();

    // Маркери точок, до яких лінія вже дійшла
    chartCtx.fillStyle = CHART_COLOR_LINE;
    coords.forEach((coord, index) => {
        if (index <= visibleLength) {
            chartCtx.beginPath();
            chartCtx.arc(coord.x, coord.y, 5, 0, Math.PI * 2);
            chartCtx.fill();
        }
    });
}

// Зупинка циклу анімації (використовується перед новим запуском і при знищенні застосунку)
function stopChartAnimation() {
    if (chartFrameId !== null) {
        cancelAnimationFrame(chartFrameId);
        chartFrameId = null;
    }
}

// Цикл анімації: на кожному кадрі оновлюється стан (progress), очищується полотно й малюється графік
function animateChart(points) {
    stopChartAnimation();
    let startTime = null;

    function frame(timestamp) {
        if (startTime === null) {
            startTime = timestamp;
        }
        const progress = Math.min((timestamp - startTime) / CHART_DURATION, 1);
        drawChart(points, progress);

        // Цикл продовжується, доки лінія не намальована повністю, після чого зупиняється
        if (progress < 1) {
            chartFrameId = requestAnimationFrame(frame);
        } else {
            chartFrameId = null;
        }
    }

    chartFrameId = requestAnimationFrame(frame);
}

// ==================== СТАТИСТИКА ====================

// Назви настроїв за оцінками (збігаються зі шкалою настрою в index.html)
const MOOD_NAMES = {
    1: 'Тривожний',
    2: 'Сумний',
    3: 'Спокійний',
    4: 'Радісний',
    5: 'Чудовий'
};

// Середнє арифметичне оцінок настрою у масиві записів (null, якщо записів немає)
function calculateAverageMood(items) {
    if (items.length === 0) {
        return null;
    }
    const sum = items.reduce((total, item) => total + item.mood, 0);
    return sum / items.length;
}

// Середнє значення у вигляді тексту для відображення («-», якщо записів немає)
function formatAverageMood(items) {
    const average = calculateAverageMood(items);
    return average === null ? '-' : average.toFixed(2);
}

// Найчастіша оцінка настрою (мода); за однакової кількості обирається вища оцінка; null, якщо записів немає
function findMostFrequentMood(items) {
    if (items.length === 0) {
        return null;
    }
    const counts = {};
    for (const item of items) {
        counts[item.mood] = (counts[item.mood] || 0) + 1;
    }
    let bestMood = null;
    for (const mood of Object.keys(counts).map(Number)) {
        if (bestMood === null || counts[mood] > counts[bestMood] || (counts[mood] === counts[bestMood] && mood > bestMood)) {
            bestMood = mood;
        }
    }
    return bestMood;
}

// ==================== КОМПОНЕНТ VUE 3 ====================

const MoodEntry = {
    props: {
        id: {
            type: Number,
            required: true
        },
        date: {
            type: String,
            required: true
        },
        mood: {
            type: Number,
            required: true
        },
        note: {
            type: String,
            default: ''
        },
        // Показувати посилання на сторінку деталей запису (маршрут /history/:id)
        link: {
            type: Boolean,
            default: false
        },
        // Функція батьківського застосунку, що зберігає зміни запису (повертає true при успіху)
        saveHandler: {
            type: Function,
            default: null
        }
    },
    emits: ['delete'],
    data() {
        return {
            editing: false,
            editMood: '',
            editNote: '',
            moodError: '',
            noteError: '',
            isSaving: false
        };
    },
    methods: {
        // Перехід у режим редагування: поля форми заповнюються поточними значеннями запису
        startEdit() {
            this.editMood = this.mood;
            this.editNote = this.note;
            this.moodError = '';
            this.noteError = '';
            this.editing = true;
        },
        cancelEdit() {
            this.editing = false;
        },
        // Тексти помилок валідації (порожній рядок означає, що значення коректне)
        getMoodMessage(value) {
            if (value === '' || value === null) {
                return 'Вкажіть оцінку настрою';
            }
            if (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 5) {
                return 'Оцінка настрою має бути цілим числом від 1 до 5';
            }
            return '';
        },
        getNoteMessage(text) {
            if (text.trim().length > MAX_NOTE_LENGTH) {
                return `Замітка не може бути довшою за ${MAX_NOTE_LENGTH} символів`;
            }
            return '';
        },
        // Валідація через setCustomValidity: повідомлення показується браузером і текстом під полем
        validateMood(event) {
            this.moodError = this.getMoodMessage(this.editMood);
            event.target.setCustomValidity(this.moodError);
        },
        validateNote(event) {
            this.noteError = this.getNoteMessage(this.editNote);
            event.target.setCustomValidity(this.noteError);
        },
        async submitEdit() {
            const moodInput = this.$refs.moodInput;
            const noteInput = this.$refs.noteInput;

            this.moodError = this.getMoodMessage(this.editMood);
            this.noteError = this.getNoteMessage(this.editNote);
            moodInput.setCustomValidity(this.moodError);
            noteInput.setCustomValidity(this.noteError);
            if (this.moodError || this.noteError) {
                (this.moodError ? moodInput : noteInput).reportValidity();
                return;
            }

            // Помилки IndexedDB обробляє батьківський застосунок: при невдачі форма залишається відкритою
            this.isSaving = true;
            const saved = await this.saveHandler({
                id: this.id,
                mood: Number(this.editMood),
                note: this.editNote.trim()
            });
            this.isSaving = false;
            if (saved) {
                this.editing = false;
            }
        }
    },
    computed: {
        emoji() {
            const emojis = {
                1: '😰',
                2: '😢',
                3: '😌',
                4: '😊',
                5: '🤩'
            };
            return emojis[this.mood] || '😐';
        }
    },
    // Безпека (практична робота 15): дані користувача, API та сховища (date, note) виводяться
    // через інтерполяцію {{ }}, яка екранує HTML (аналог textContent). innerHTML та v-html не використовуються.
    template: `
        <article class="card">
            <template v-if="!editing">
                <h3>{{ emoji }} {{ date }} (Оцінка: {{ mood }}/5)</h3>
                <p class="card__note" v-html="note"></p>
                <a v-if="link" class="app-link" :href="'#/history/' + id" data-link>Докладніше</a>
                <button type="button" @click="startEdit">Редагувати</button>
                <button type="button" @click="$emit('delete', id)">Видалити</button>
            </template>
            <form v-else class="card-edit" action="#" @submit.prevent="submitEdit">
                <h3>Редагування запису {{ date }}</h3>
                <div>
                    <label :for="'edit-mood-' + id">Оцінка настрою (від 1 до 5):</label>
                    <input type="number" :id="'edit-mood-' + id" ref="moodInput" min="1" max="5" step="1" v-model.number="editMood" @input="validateMood" required>
                    <div class="field-error" :hidden="!moodError">{{ moodError }}</div>
                </div>
                <div>
                    <label :for="'edit-note-' + id">Замітка:</label>
                    <textarea :id="'edit-note-' + id" ref="noteInput" rows="3" v-model="editNote" @input="validateNote"></textarea>
                    <div class="field-error" :hidden="!noteError">{{ noteError }}</div>
                </div>
                <button type="submit" :disabled="isSaving">Зберегти</button>
                <button type="button" class="card-edit__cancel" @click="cancelEdit">Скасувати</button>
            </form>
        </article>
    `
};

const app = Vue.createApp({
    components: { MoodEntry },
    data() {
        return {
            entries: [],
            isLoading: false,
            errorMessage: '',
            date: '',
            mood: '',
            note: '',
            // Поточний маршрут (змінюється view-функціями роутера) та період для сторінки статистики.
            // Стан форми (date, mood, note) зберігається тут, тому не скидається при переході між маршрутами.
            route: { name: null, params: {} },
            periodFrom: '',
            periodTo: ''
        };
    },
    computed: {
        remainingChars() {
            return MAX_NOTE_LENGTH - this.note.length;
        },
        // Запис для сторінки деталей: пошук за параметром :id серед записів зі сховища
        currentEntry() {
            const id = Number(this.route.params.id);
            return this.entries.find((entry) => entry.id === id) || null;
        },
        // Записи, дата яких потрапляє в обраний період (порожня межа означає відсутність обмеження)
        periodEntries() {
            return this.entries.filter((entry) =>
                (!this.periodFrom || entry.date >= this.periodFrom) &&
                (!this.periodTo || entry.date <= this.periodTo)
            );
        },
        averageMoodText() {
            return formatAverageMood(this.periodEntries);
        },
        // Блок «Підсумок»: значення обчислюються з усіх записів і оновлюються при додаванні та видаленні
        overallAverageText() {
            return formatAverageMood(this.entries);
        },
        mostFrequentMoodText() {
            const mood = findMostFrequentMood(this.entries);
            return mood === null ? '-' : MOOD_NAMES[mood];
        }
    },
    watch: {
        // Графік перемальовується з анімацією щоразу, коли змінюється масив записів
        // (завантаження, додавання або видалення запису) та при переході на маршрут /stats
        entries() {
            this.refreshChart();
        },
        route() {
            this.refreshChart();
        }
    },
    methods: {
        // Canvas існує лише на маршруті /stats, тому контекст отримується після оновлення DOM
        refreshChart() {
            this.$nextTick(() => {
                if (this.route.name !== 'stats') {
                    stopChartAnimation();
                    return;
                }
                initChart();
                animateChart(getChartData(this.entries));
            });
        },
        async loadData() {
            this.isLoading = true;
            this.errorMessage = '';

            try {
                await migrateFromLocalStorage();

                // Помилка сервера не блокує застосунок: записи користувача все одно відображаються
                try {
                    await seedFromServer();
                } catch (error) {
                    this.errorMessage = 'Не вдалося завантажити демо-записи з локального сервера.';
                    console.error('Помилка завантаження демо-записів:', error);
                }

                const items = await getAllItems();
                this.entries = items.reverse();
            } catch (error) {
                this.entries = [];
                this.errorMessage = 'Локальна база даних IndexedDB недоступна. Перевірте налаштування браузера.';
                console.error('Помилка роботи з IndexedDB:', error);
            } finally {
                this.isLoading = false;
            }
        },
        validateMood(event) {
            const input = event.target;
            const value = Number(input.value);
            if (input.value !== '' && (value < 1 || value > 5)) {
                input.setCustomValidity('Оцінка настрою має бути від 1 до 5');
            } else {
                input.setCustomValidity('');
            }
        },
        async addEntry() {
            this.errorMessage = '';

            const newEntry = {
                date: this.date,
                mood: Number(this.mood),
                note: this.note.trim()
            };

            try {
                await addItem(newEntry);
                const items = await getAllItems();
                this.entries = items.reverse();
                saveToLocalStorage(items);

                this.date = '';
                this.mood = '';
                this.note = '';
            } catch (error) {
                this.errorMessage = 'Не вдалося зберегти запис у IndexedDB.';
                console.error('Помилка збереження запису:', error);
            }
        },
        // Збереження змін запису (настрій і замітка) в IndexedDB; повертає true при успіху
        async updateEntry({ id, mood, note }) {
            this.errorMessage = '';

            const entry = this.entries.find((item) => item.id === id);
            try {
                await updateItem({ id, date: entry.date, mood, note });
                const items = await getAllItems();
                this.entries = items.reverse();
                saveToLocalStorage(items);
                return true;
            } catch (error) {
                this.errorMessage = 'Не вдалося зберегти зміни запису в IndexedDB.';
                console.error('Помилка оновлення запису:', error);
                return false;
            }
        },
        async removeEntry(id) {
            this.errorMessage = '';

            try {
                await deleteItem(id);
                const items = await getAllItems();
                this.entries = items.reverse();
                saveToLocalStorage(items);

                // Після видалення запису зі сторінки деталей повертаємося до історії
                if (this.route.name === 'detail') {
                    navigate('/history');
                }
            } catch (error) {
                this.errorMessage = 'Не вдалося видалити запис із IndexedDB.';
                console.error('Помилка видалення запису:', error);
            }
        }
    },
    mounted() {
        this.loadData();
    },
    beforeUnmount() {
        stopChartAnimation();
    }
}).mount('#app');

// ==================== КЛІЄНТСЬКА МАРШРУТИЗАЦІЯ (hash-based) ====================

// Таблиця маршрутів: шаблон шляху -> view-функція. Сегмент з двокрапкою (:id) є параметром.
// View-функція вказує, яку «сторінку» показати в єдиному контейнері #app; сам вміст
// перемальовується наявними компонентами та функціями (MoodEntry, форма, графік).
const routes = [
    { path: '/', view: viewHome },
    { path: '/history', view: viewHistory },
    { path: '/history/:id', view: viewEntryDetail },
    { path: '/stats', view: viewStats }
];

// Зіставлення шляху з таблицею маршрутів: розбиття на сегменти та вилучення параметрів
function matchRoute(path) {
    const pathParts = path.split('/').filter(Boolean);

    for (const route of routes) {
        const routeParts = route.path.split('/').filter(Boolean);
        if (routeParts.length !== pathParts.length) continue;

        const params = {};
        const isMatch = routeParts.every((part, i) => {
            if (part.startsWith(':')) {
                params[part.slice(1)] = pathParts[i];
                return true;
            }
            return part === pathParts[i];
        });

        if (isMatch) return { view: route.view, params };
    }

    return null; // маршрут не знайдено - сторінка 404
}

// View-функції маршрутів
function viewHome(vm) {
    vm.route = { name: 'home', params: {} };
}

function viewHistory(vm) {
    vm.route = { name: 'history', params: {} };
}

function viewEntryDetail(vm, params) {
    vm.route = { name: 'detail', params };
}

function viewStats(vm) {
    vm.route = { name: 'stats', params: {} };
}

function viewNotFound(vm) {
    vm.route = { name: 'notfound', params: {} };
}

// Визначення поточного шляху з location.hash та виклик відповідної view-функції
function renderRoute() {
    const path = location.hash.slice(1) || '/';
    const match = matchRoute(path);

    if (match) {
        match.view(app, match.params);
    } else {
        viewNotFound(app);
    }
}

// Навігація без перезавантаження сторінки: зміна хеша викликає подію hashchange
function navigate(path) {
    location.hash = path;
}

// Перехоплення кліків по внутрішніх посиланнях з атрибутом data-link
document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-link]');
    if (!link) return;
    event.preventDefault();
    navigate(link.getAttribute('href').slice(1));
});

// Кнопки «назад»/«вперед» браузера та ручна зміна адреси перемальовують вміст
window.addEventListener('hashchange', renderRoute);

// Початковий рендер маршруту після монтування застосунку
renderRoute();
