import {defineElement, html} from 'element-vir';
import {screenStyles} from '../styles.js';

export const QueueScreen = defineElement()({
    tagName: 'me-queue-screen',
    styles: screenStyles,
    render() {
        return html`
            <h2>Queue</h2>
            <p class="card">Your queue is empty.</p>
        `;
    },
});
