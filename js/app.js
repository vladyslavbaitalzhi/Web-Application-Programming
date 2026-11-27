// Обрано Vue 3 через просте підключення одним CDN-скриптом без Babel та зручну підтримку обчислюваних властивостей (computed).
console.log('app.js підключено');

const MAX_NOTE_LENGTH = 200;

// Ключі для localStorage та параметри IndexedDB (Варіант 3)
const STORAGE_KEY = 'moodEntries';
const MIGRATED_KEY = 'moodEntriesMigrated';
const DB_NAME = 'MoodTrackerDB';
const DB_VERSION = 1;
const STORE_NAME = 'moodEntries';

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
        }
    },
    emits: ['delete'],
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
    template: `
        <article class="card">
            <h3>{{ emoji }} {{ date }} (Оцінка: {{ mood }}/5)</h3>
            <p class="card__note">{{ note }}</p>
            <button type="button" @click="$emit('delete', id)">Видалити</button>
        </article>
    `
};

Vue.createApp({
    components: { MoodEntry },
    data() {
        return {
            entries: [],
            isLoading: false,
            errorMessage: '',
            date: '',
            mood: '',
            note: ''
        };
    },
    computed: {
        remainingChars() {
            return MAX_NOTE_LENGTH - this.note.length;
        }
    },
    methods: {
        async loadData() {
            this.isLoading = true;
            this.errorMessage = '';

            try {
                await migrateFromLocalStorage();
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
        async removeEntry(id) {
            this.errorMessage = '';

            try {
                await deleteItem(id);
                const items = await getAllItems();
                this.entries = items.reverse();
                saveToLocalStorage(items);
            } catch (error) {
                this.errorMessage = 'Не вдалося видалити запис із IndexedDB.';
                console.error('Помилка видалення запису:', error);
            }
        }
    },
    mounted() {
        this.loadData();
    }
}).mount('#app');