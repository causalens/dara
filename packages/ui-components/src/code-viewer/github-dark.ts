import { type PrismTheme } from 'prism-react-renderer';

/**
 * Token colours after GitHub's dark theme, which Nara uses for code on dark pages. The background is left to the code
 * block so it sits in the app's own surface colour.
 */
const githubDark: PrismTheme = {
    plain: { color: '#E6EDF3', backgroundColor: 'transparent' },
    styles: [
        { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: '#8B949E', fontStyle: 'italic' } },
        { types: ['keyword', 'operator', 'important', 'atrule', 'selector'], style: { color: '#FF7B72' } },
        { types: ['string', 'char', 'regex', 'attr-value', 'url'], style: { color: '#A5D6FF' } },
        { types: ['function', 'function-variable'], style: { color: '#D2A8FF' } },
        { types: ['number', 'boolean', 'constant', 'symbol', 'property', 'attr-name'], style: { color: '#79C0FF' } },
        { types: ['class-name', 'builtin', 'variable', 'namespace', 'decorator'], style: { color: '#FFA657' } },
        { types: ['tag', 'inserted'], style: { color: '#7EE787' } },
        { types: ['deleted'], style: { color: '#FFA198' } },
        { types: ['punctuation', 'interpolation-punctuation'], style: { color: '#C9D1D9' } },
    ],
};

export default githubDark;
