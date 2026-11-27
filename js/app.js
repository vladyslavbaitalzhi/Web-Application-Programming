// Обрано Vue 3 через просте підключення одним CDN-скриптом без Babel та зручну підтримку обчислюваних властивостей (computed).
console.log('app.js підключено');

const API_URL = 'https://jsonplaceholder.typicode.com/comments?postId=1';
const MAX_NOTE_LENGTH = 200;

/*
// Функцію ручного DOM-рендерингу з практикуму 7 замінено декларативним компонентом MoodEntry у Vue 3.
function renderMoodHistory(entries) {
    listContainer.innerHTML = '';

    entries.forEach(entry => {
        const card = document.createElement('article');
        card.classList.add('card');

        const title = document.createElement('h3');
        title.textContent = entry.name;

        const body = document.createElement('p');
        body.classList.add('card__note');
        body.textContent = entry.body;

        const email = document.createElement('small');
        email.classList.add('card__email');
        email.textContent = entry.email;

        card.append(title, body, email);
        listContainer.append(card);
    });
}
*/

const MoodEntry = {
    props: {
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
                const response = await fetch(API_URL);

                if (!response.ok) {
                    throw new Error(`Сервер відповів кодом ${response.status}`);
                }

                const data = await response.json();
                this.entries = data.map((item, index) => ({
                    id: item.id,
                    date: `2026-11-${String(20 + index).padStart(2, '0')}`,
                    mood: ((item.id - 1) % 5) + 1,
                    note: item.body
                }));
            } catch (error) {
                this.entries = [];
                this.errorMessage = 'Записи тимчасово недоступні';
                console.error('Помилка завантаження даних:', error);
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
        addEntry() {
            const newEntry = {
                id: Date.now(),
                date: this.date,
                mood: Number(this.mood),
                note: this.note.trim()
            };

            this.entries.unshift(newEntry);

            this.date = '';
            this.mood = '';
            this.note = '';
        }
    },
    mounted() {
        this.loadData();
    }
}).mount('#app');