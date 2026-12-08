import { api } from '../api.js';
import { h, icon } from '../ui.js';

export default function authScreen(hasPassword, onDone) {
  const setup = !hasPassword;
  const input = h('input', {
    class: 'input',
    type: 'password',
    name: 'password',
    autocomplete: setup ? 'new-password' : 'current-password',
    placeholder: setup ? 'Choose a passphrase (6+ characters)' : 'Your passphrase',
    autofocus: true,
    required: true
  });
  const error = h('p', { class: 'chip', style: { color: 'var(--cinnabar)', borderColor: 'rgba(255,128,114,.4)' }, hidden: true });
  const submit = h('button', { class: 'btn primary lg', type: 'submit' }, setup ? 'Create and enter' : 'Unlock');
  const form = h('form', { class: 'stack', novalidate: true },
    h('div', { class: 'field' },
      h('label', { for: 'pass' }, setup ? 'New passphrase' : 'Passphrase'),
      input
    ),
    error,
    submit
  );
  input.id = 'pass';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    const password = input.value;
    if (password.length < 6) {
      error.hidden = false;
      error.textContent = 'Six characters or more, please.';
      return;
    }
    submit.disabled = true;
    submit.textContent = setup ? 'Creating…' : 'Checking…';
    try {
      await api.post(setup ? '/api/setup' : '/api/login', { password });
      onDone();
    } catch (err) {
      error.hidden = false;
      error.textContent = err.message;
      submit.disabled = false;
      submit.textContent = setup ? 'Create and enter' : 'Unlock';
      input.select();
    }
  });

  return h('div', { class: 'auth-wrap' },
    h('div', { class: 'auth-card glass fluted' },
      h('div', { class: 'brand' },
        h('span', { class: 'brand-mark', html: icon('spark', 18) }),
        h('span', { class: 'brand-text' }, h('strong', {}, '知星'), h('small', {}, 'Zhīxīng'))
      ),
      h('div', { class: 'stack', style: { gap: '8px' } },
        h('h1', {}, setup ? 'Set your passphrase' : 'Welcome back'),
        h('p', { class: 'lede small' },
          setup
            ? 'This is a one-person app. One passphrase, stored as a hash on this machine, protects your progress.'
            : 'One user, one passphrase. Everything lives in ./data on this machine.'
        )
      ),
      form,
      h('p', { class: 'hint' },
        setup
          ? 'Nothing leaves your computer: no account, no sync, no course marketplace.'
          : 'Forgot it? Stop the server and delete data/auth.json — your progress is kept.'
      )
    )
  );
}
