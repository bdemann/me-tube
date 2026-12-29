import {defineElement, html} from 'element-vir';
import {screenStyles} from '../styles.js';

export const SettingsScreen = defineElement()({
    tagName: 'me-settings-screen',
    styles: screenStyles,
    render() {
        return html`
            <h2>Settings</h2>
            <p class="card">Nothing to set up yet.</p>
        `;
    },
});
