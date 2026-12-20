from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys
from pathlib import Path


def carregar_manifesto(path: Path) -> dict:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def salvar_manifesto(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def chave_hash(texto: str, engine: str, voice: str, rate: str) -> str:
    payload = f"{engine}|{voice}|{rate}|{texto.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


async def sintetizar_edge_tts(texto: str, destino: Path, voice: str, rate: str) -> None:
    import edge_tts  # type: ignore

    communicate = edge_tts.Communicate(text=texto, voice=voice, rate=rate)
    await communicate.save(str(destino))


def sintetizar_gtts(texto: str, destino: Path) -> None:
    from gtts import gTTS  # type: ignore

    tts = gTTS(text=texto, lang="ca")
    tts.save(str(destino))


def coletar_itens(data_dir: Path, tema_filtro: str | None) -> list[tuple[Path, dict]]:
    temas_dir = data_dir / "temas"
    if not temas_dir.exists():
        raise FileNotFoundError(f"Pasta de temas não encontrada: {temas_dir}")

    arquivos = sorted(temas_dir.glob("*.json"))
    if tema_filtro:
        arquivos = [p for p in arquivos if p.stem == tema_filtro]

    itens: list[tuple[Path, dict]] = []
    for arq in arquivos:
        conteudo = json.loads(arq.read_text(encoding="utf-8"))
        for item in conteudo.get("itens", []):
            if item.get("ca") and item.get("audio"):
                itens.append((arq, item))
    return itens


async def processar(args: argparse.Namespace) -> None:
    project_root = Path(args.project_root).resolve()
    data_dir = project_root / "data"
    manifest_path = project_root / "assets" / "audio" / ".manifest.json"
    manifesto = carregar_manifesto(manifest_path)

    itens = coletar_itens(data_dir, args.tema)
    if not itens:
        print("Nenhum item encontrado para processar.")
        return

    gerados = 0
    ignorados = 0
    erros = 0

    for arq_tema, item in itens:
        texto = str(item["ca"]).strip()
        audio_rel = str(item["audio"]).lstrip("/\\")
        destino = project_root / audio_rel
        destino.parent.mkdir(parents=True, exist_ok=True)

        h = chave_hash(texto, args.engine, args.voice, args.rate)
        chave_manifesto = audio_rel.replace("\\", "/")

        if (
            not args.force
            and destino.exists()
            and destino.stat().st_size > 0
            and manifesto.get(chave_manifesto) == h
        ):
            ignorados += 1
            continue

        try:
            if args.engine == "edge":
                await sintetizar_edge_tts(texto, destino, args.voice, args.rate)
            elif args.engine == "gtts":
                sintetizar_gtts(texto, destino)
            else:
                raise ValueError(f"Engine desconhecida: {args.engine}")

            manifesto[chave_manifesto] = h
            gerados += 1
            print(f"[OK] {chave_manifesto} <- \"{texto}\" ({arq_tema.name})")
        except Exception as exc:
            erros += 1
            print(f"[ERRO] {chave_manifesto} ({texto}): {exc}", file=sys.stderr)

    salvar_manifesto(manifest_path, manifesto)
    print(f"\nResumo: {gerados} gerados, {ignorados} ignorados, {erros} erros.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Gera arquivos MP3 de pronúncia em catalão a partir dos JSONs de temas."
    )
    parser.add_argument(
        "--project-root",
        default=".",
        help="Raiz do projeto (padrão: .)",
    )
    parser.add_argument(
        "--tema",
        default=None,
        help="Processa apenas um tema específico (ex.: al-restaurant)",
    )
    parser.add_argument(
        "--engine",
        choices=["edge", "gtts"],
        default="edge",
        help="Motor de TTS (padrão: edge)",
    )
    parser.add_argument(
        "--voice",
        default="ca-ES-JoanaNeural",
        help="Voz do edge-tts (ex.: ca-ES-JoanaNeural, ca-ES-EnricNeural)",
    )
    parser.add_argument(
        "--rate",
        default="-5%",
        help="Velocidade no edge-tts (ex.: -10%, +0%)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regera todos os áudios mesmo que já existam no manifesto",
    )
    return parser.parse_args()


if __name__ == "__main__":
    asyncio.run(processar(parse_args()))
