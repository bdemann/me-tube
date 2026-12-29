import {defineElement, html} from 'element-vir';
import {screenStyles} from '../styles.js';

export const FeedScreen = defineElement()({
    tagName: 'me-feed-screen',
    styles: screenStyles,
    render() {
        return html`
            <h2>Feed</h2>
            <p class="card">No episodes yet.</p>
        `;
    },
});
