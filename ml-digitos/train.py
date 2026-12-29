"""Treina uma rede neural para reconhecer dígitos e salva os pesos."""
import json
from pathlib import Path

import numpy as np
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier

X, y = load_digits(return_X_y=True)
X = X / 16.0
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y
)


def shift(data, dx, dy):
    """Desloca as imagens 8x8, preenchendo a borda com zero."""
    img = np.pad(data.reshape(-1, 8, 8), ((0, 0), (1, 1), (1, 1)))
    return img[:, 1 - dy : 9 - dy, 1 - dx : 9 - dx].reshape(-1, 64)


# aumento de dados só no treino
moves = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]
X_aug = np.vstack([shift(X_train, dx, dy) for dx, dy in moves])
y_aug = np.tile(y_train, len(moves))

clf = MLPClassifier(hidden_layer_sizes=(128,), alpha=1e-3, max_iter=300, random_state=42)
clf.fit(X_aug, y_aug)
accuracy = float(clf.score(X_test, y_test))

out = Path(__file__).parent / "model"
out.mkdir(exist_ok=True)
np.savez_compressed(
    out / "digits.npz",
    w1=clf.coefs_[0], b1=clf.intercepts_[0],
    w2=clf.coefs_[1], b2=clf.intercepts_[1],
)
(out / "metrics.json").write_text(
    json.dumps({"accuracy": round(accuracy, 4), "test_samples": len(y_test)})
)
print(f"Acurácia no teste: {accuracy:.2%} ({len(y_test)} amostras)")
