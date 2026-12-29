# Reconhecedor de dígitos (ML na nuvem)

Rede neural (scikit-learn) servida por FastAPI, com página para desenhar o número.

## Rodar

    pip install -r requirements-dev.txt
    python train.py
    pytest -q
    uvicorn api.index:app --reload

## Publicar

- Vercel: `vercel deploy`
- Google Cloud Run: `gcloud run deploy --source .`

## Limite

O modelo foi treinado com imagens 8x8; em desenhos feitos à mão ele erra mais do que no conjunto de teste.
