"""First-order Takagi-Sugeno fuzzy model from STEP 19-20 of the Colab notebook, run with numpy."""
import numpy as np


class FuzzyModel:
    classes_ = np.array([0, 1])  # 1 = Alzheimer's

    def __init__(self, a):
        self.a = a
        self.n_cond = a['centres'].shape[1]  # the first features of `order` form the IF part

    def _parts(self, f):
        a = self.a
        z = ((f[:, a['order']] - a['mean']) / a['scale']).astype('float32')
        d = (((z[:, None, :self.n_cond] - a['centres']) / a['widths']) ** 2).sum(-1)
        g = np.exp(-0.5 * (d - d.min(1, keepdims=True)))
        g /= g.sum(1, keepdims=True)  # how strongly each rule fires, per window
        out = 1 / (1 + np.exp(-(z @ a['w'].T + a['b'])))  # each rule's own score
        return z, g, out

    def predict_proba(self, f):
        _, g, out = self._parts(f)
        p = (g * out).sum(1)
        return np.column_stack([1 - p, p])

    def explain(self, f, names):
        """Rules with how much each fired for this recording, and the largest score drivers."""
        a = self.a
        z, g, out = self._parts(f)
        used = [names[i] for i in a['order']]
        rules = []
        for r, centres in enumerate(a['centres']):
            conditions = []
            for name, c in zip(used, centres):
                feature, channel = name.rsplit('_', 1)
                level = 'low' if c < -0.4 else 'high' if c > 0.4 else 'medium'
                conditions.append({'feature': feature, 'channel': channel, 'level': level})
            rules.append({'conditions': conditions, 'firing': float(g[:, r].mean()),
                          'score': float((g[:, r] * out[:, r]).sum() / max(g[:, r].sum(), 1e-12))})
        # approximate: the rules' weights mixed by how strongly each fired
        effect = ((g @ a['w']) * z).mean(axis=0)
        top = np.argsort(-np.abs(effect))[:8]
        drivers = [{'feature': used[i].rsplit('_', 1)[0], 'channel': used[i].rsplit('_', 1)[1],
                    'effect': float(effect[i]), 'z': float(z[:, i].mean())} for i in top]
        return {'rules': rules, 'drivers': drivers}
