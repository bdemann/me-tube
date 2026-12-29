import {css} from 'element-vir';

/** Type and cards every screen shares. */
export const screenStyles = css`
    :host {
        display: block;
        color: var(--me-text);
    }

    h2 {
        margin: 16px 0 8px;
        font-size: 20px;
    }

    p {
        margin: 6px 0;
    }

    .card {
        box-sizing: border-box;
        margin: 0 0 12px;
        padding: 16px;
        border: 1px solid var(--me-border);
        border-radius: 14px;
        background: var(--me-surface);
        color: var(--me-muted);
    }
`;
