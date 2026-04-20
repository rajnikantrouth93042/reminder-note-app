const form = document.getElementById('note-form');
const input = document.getElementById('noteInput');
const reminderInput = document.getElementById('reminderTime');
const notescontainer = document.getElementById('notescontainer');

let notes = JSON.parse(localStorage.getItem('notes')) || [];

// remove old notes after 24 hours
const oneDay = 24 * 60 * 60 * 1000;

notes = notes.filter(note => {
    return note.createdAt && (Date.now() - note.createdAt < oneDay);
});

// ask notification permission
if (Notification.permission !== 'granted') {
    Notification.requestPermission();
}

// save notes
function saveNotes() {
    localStorage.setItem('notes', JSON.stringify(notes));
}

saveNotes();

// voice reminder
function speakReminder(text) {
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-US';
    speech.rate = 1;
    speech.pitch = 1;
    window.speechSynthesis.speak(speech);
}

// AI model
let model = null;
let modelLoaded = false;

async function loadAIModel() {
    try {
        model = await use.load();
        modelLoaded = true;
        console.log('AI Model Loaded');
    } catch (err) {
        console.log('AI model failed:', err);
    }
}

loadAIModel();

// sample categories
const categories = {
    Study: [
        'study for exam',
        'finish assignment',
        'complete homework',
        'revise notes'
    ],
    Work: [
        'meeting with client',
        'office work',
        'finish project',
        'send email'
    ],
    Health: [
        'go to gym',
        'doctor appointment',
        'take medicine',
        'morning walk'
    ],
    Personal: [
        'buy groceries',
        'call mom',
        'clean room',
        'watch movie'
    ]
};

// smart category detection
async function getCategory(task) {
    if (!modelLoaded || !model) return 'Personal';

    const taskEmbedding = await model.embed([task]);

    let bestCategory = 'Personal';
    let bestScore = -1;

    for (const category in categories) {
        for (const sample of categories[category]) {
            const sampleEmbedding = await model.embed([sample]);

            const similarity = tf.losses.cosineDistance(
                taskEmbedding,
                sampleEmbedding,
                1
            ).dataSync()[0];

            const score = 1 - similarity;

            if (score > bestScore) {
                bestScore = score;
                bestCategory = category;
            }
        }
    }

    return bestCategory;
}

// show tasks
function displaynotes() {
    notescontainer.innerHTML = '';

    notes.forEach((note, index) => {
        const div = document.createElement('div');
        div.className = 'note';

        div.innerHTML = `
            <p>${note.text}</p>

            <small>Category: ${note.category}</small>

            <small>
                Reminder:
                ${new Date(note.remindAt).toLocaleString()}
            </small>

            ${
                note.reminded
                    ? '<small style="color:red;">You forgot this task!</small>'
                    : ''
            }

            ${
                note.missedCount > 0
                    ? `<small style="color:orange;">
                        Tum yeh task ${note.missedCount} baar bhool gaye ho
                       </small>`
                    : ''
            }

            <button onclick="editnote(${index})">Edit</button>
            <button onclick="deletenotes(${index})">Delete</button>
        `;

        notescontainer.appendChild(div);
    });
}

// add task
form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const task = input.value.trim();

    if (task === '') {
        alert('Please enter a task');
        return;
    }

    let remindAt;

    // if user selected time
    if (reminderInput.value !== '') {
        remindAt = new Date(reminderInput.value).getTime();
    } else {
        // ask manually
        const userTime = prompt(
            `Tum "${task}" task kis time pe karna chahte ho?\n\nExample:\n2026-04-18 18:30`
        );

        if (!userTime) return;

        remindAt = new Date(userTime.replace(' ', 'T')).getTime();

        if (isNaN(remindAt)) {
            alert('Wrong format. Example: 2026-04-18 18:30');
            return;
        }
    }

    // prevent duplicate task
    const alreadyExists = notes.some(note => {
        return (
            note.text.toLowerCase() === task.toLowerCase() &&
            note.remindAt === remindAt
        );
    });

    if (alreadyExists) {
        alert('Ye task already added hai.');
        return;
    }

    const category = await getCategory(task);

    notes.push({
        text: task,
        category: category,
        remindAt: remindAt,
        reminded: false,
        missedCount: 0,
        createdAt: Date.now()
    });

    saveNotes();

    input.value = '';
    reminderInput.value = '';

    displaynotes();
});

// delete task
function deletenotes(index) {
    notes.splice(index, 1);
    saveNotes();
    displaynotes();
}

// edit task
function editnote(index) {
    const updated = prompt('Edit your task:', notes[index].text);

    if (updated && updated.trim() !== '') {
        notes[index].text = updated.trim();
        saveNotes();
        displaynotes();
    }
}

// check reminders
function checkReminders() {
    const now = Date.now();

    notes.forEach(note => {
        // remove after 24 hours
        if (note.createdAt && now - note.createdAt > oneDay) {
            note.deleteMe = true;
        }

        // reminder
        if (now >= note.remindAt && !note.reminded) {
            note.reminded = true;
            note.missedCount++;

            const message = `You forgot your ${note.category} task: ${note.text}`;

            if (Notification.permission === 'granted') {
                new Notification('AI Reminder', {
                    body: message
                });
            } else {
                alert(message);
            }

            speakReminder(message);

            // if user misses many times
            if (note.missedCount >= 3) {
                const change = confirm(
                    `Tum "${note.text}" task ${note.missedCount} baar bhool gaye ho.\n\nReminder time change karna chahte ho?`
                );

                if (change) {
                    const newTime = prompt(
                        'New time do.\nExample: 2026-04-20 18:30'
                    );

                    if (newTime) {
                        const nextTime = new Date(
                            newTime.replace(' ', 'T')
                        ).getTime();

                        if (!isNaN(nextTime)) {
                            note.remindAt = nextTime;
                            note.reminded = false;
                        }
                    }
                }
            }
        }
    });

    // remove expired notes
    notes = notes.filter(note => !note.deleteMe);

    saveNotes();
    displaynotes();
}

// check every second
setInterval(checkReminders, 1000);

// initial load
displaynotes();
checkReminders();