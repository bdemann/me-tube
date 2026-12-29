import {defineElement, html} from 'element-vir';
import {screenStyles} from '../styles.js';

export const SubscriptionsScreen = defineElement()({
    tagName: 'me-subscriptions-screen',
    styles: screenStyles,
    render() {
        return html`
            <h2>Subscriptions</h2>
            <p class="card">No subscriptions yet.</p>
        `;
    },
});
