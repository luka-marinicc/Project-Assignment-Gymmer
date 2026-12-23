# PPR - porazdeljeno popravljanje kontrasta slik

Implementacija 2. člana (Luka) po končnem načrtu mikroskupine. Modul je pripravljen za povezavo s FastAPI; končno točko in povezavo z YOLO implementira Srećko.

## Kaj program naredi

Proces 0 naloži 8-bitno RGB sliko. En `MPI_Bcast` pošlje celoten raster vsem procesom. Vsak proces neodvisno obdela svoj neprekinjen razpon vrstic po formuli iz načrta:

```cpp
float v = (original - 128) * 1.2f + 128;
unsigned char result = (unsigned char) std::clamp(v, 0.0f, 255.0f);
```

Vrednost se omeji na 0-255, decimalni del pa odreže kot v načrtu. Proces 0 sodeluje pri izračunu in zbere popravljene vrstice. Pri višini, deljivi s številom procesov, je uporabljen `MPI_Gather`; sicer `MPI_Gatherv` ohrani tudi preostale vrstice. Delujejo tudi prazni kosi, ko je procesov več kot vrstic.

Za 1024 x 768 RGB in 4 procese vsak obdeluje 192 vrstic oziroma 589.824 komponent. Vsi dobijo celoten vhod, velik 2.359.296 bajtov.

## Datoteke

| Datoteka | Namen |
| --- | --- |
| `src/contrast_mpi.cpp` | C++17/MPI program, formula kontrasta, delitev vrstic in meritve. |
| `image_runner.py` | JPEG/PNG -> RGB -> MPI -> PNG; CLI in funkcija za integracijo. |
| `benchmark.py` | Ogrevanje in ponovitve za 1, 2 in 4 procese; preverjanje pikslov in CSV. |
| `scripts/generate_sample.py` | Lastna demonstracijska slika 1024 x 768. |
| `scripts/run_distributed.sh` | Zagon ali meritve na več vozliščih s profilom N03. |
| `hosts.tailscale.example` | Splošna predloga; kopiraj v ignorirani `hosts.local` in prilagodi vozlišča. |
| `scripts/orted_no_gl.sh` | Izbirni obvoz zatikanja hwloc GL v WSL pri oddaljenem zagonu. |
| `tests/test_contrast.py` | 21 funkcionalnih testov z dejanskimi MPI procesi. |
| `docs/INTEGRATION.md` | Pogodba za Srećkovo povezavo s FastAPI in YOLO. |
| `docs/VERIFICATION.md` | Izvedeno preverjanje in meje dokazov. |

## 1. Priprava v Ubuntu/WSL

Vsi računalniki potrebujejo Open MPI z razvojnimi glavami in C++17. Na obeh naj bo ista različica Open MPI. Vajin N03 je uporabljal Ubuntu 24.04 in Open MPI 4.1.6.

```bash
sudo apt update
sudo apt install -y build-essential openmpi-bin libopenmpi-dev python3-venv
```

Naslednje ukaze izvajaj iz korena Gymmerja:

```bash
python3 -m venv PPR/.venv
PPR/.venv/bin/python -m pip install -r PPR/requirements-test.txt
make -C PPR
```

Sama obdelava potrebuje Pillow. NumPy je potreben za teste in neodvisno preverjanje v merilniku. C++ jedro ne potrebuje OpenCV ali modelov YOLO: uporablja RGB PPM P6 brez izgub. Pretvorba iz običajne fotografije se izvede pred MPI klicem. Vse RGB komponente spremeni C++ program.

## 2. Prvi lokalni zagon

Če se v WSL MPI zatakne že pri `--help`, pred lokalnimi zagoni in testi izvedi `export HWLOC_COMPONENTS=-gl`. To izklopi zaznavanje GL v hwloc; MPI izračuna ne spreminja. Za oddaljeni daemon je spodaj opisan ločen wrapper.

```bash
PPR/.venv/bin/python PPR/scripts/generate_sample.py --output PPR/examples/input.png
PPR/.venv/bin/python PPR/image_runner.py \
    --input PPR/examples/input.png \
    --output PPR/results/corrected.png \
    --processes 4 \
    --metadata PPR/results/run-4.json
```

Program shrani PNG in izpiše JSON z dimenzijami, uporabljenim MPI zbiranjem, časovnimi meritvami ter rangom, vozliščem in vrsticami vsakega procesa. Če ima računalnik manj razpoložljivih slotov kot zahtevanih procesov, za lokalni funkcionalni preizkus dodaj `--mpi-arg=--oversubscribe`.

C++ program lahko pokličeš tudi neposredno s PPM:

```bash
mpirun -np 4 PPR/build/contrast_mpi --input input.ppm --output corrected.ppm
```

Pravice dostopa do vhodne in izhodne slike potrebuje samo proces 0. Izhodna mapa pri neposrednem C++ klicu mora obstajati. Pri klicu prek Python runnerja se ustvari samodejno.

## 3. Preverjanje

```bash
PPR/.venv/bin/python -m unittest discover -s PPR/tests -v
```

Pričakovani rezultat: `Ran 21 tests ... OK`. Preverjajo se tudi neenake velikosti delov, vse vrednosti kanalov 0-255, EXIF, siva/RGBA slika, napačen vhod in zaključek vseh procesov ob napaki. NumPy referenca uporablja float32, kar ustreza `float` iz načrta. Samo primerjava izhodov med procesi ne bi zadostovala, zato rezultat primerjamo tudi z neodvisno referenco.

## 4. Meritve 1, 2 in 4 procesov

```bash
PPR/.venv/bin/python PPR/benchmark.py \
    --input PPR/examples/input.png \
    --output PPR/results/local.csv \
    --processes 1 2 4 --warmups 1 --repeats 5
```

Izhod se pri vsakem zagonu preveri po vseh RGB vrednostih. CSV shrani vse ponovitve. `MPI_Wtime` meri:

- `broadcast_seconds`: pošiljanje celotne slike;
- `compute_seconds`: lokalni izračun, poročan največji čas med procesi;
- `gather_seconds`: zbiranje popravljenih vrstic;
- `algorithm_seconds`: pošiljanje + izračun + zbiranje, vključno z vmesnimi sinhronizacijami;
- `read_seconds` in `write_seconds`: branje/pisanje PPM pri procesu 0.

Python poleg tega meri `launch_seconds` za celoten klic MPI, vključno z zagonom in zaključkom procesov, ter `wall_seconds` s pretvorbami slik. Faze poročajo maksimum vsake faze posebej; njihova vsota ni nujno enaka maksimumu skupnega časa. Časov različnih merilnih meja ne delimo med seboj pri izračunu pospeška. Za tako enostavno formulo lahko komunikacija in zagon prevladujeta nad izračunom; poročamo dejanske meritve.

## 5. Dva fizična računalnika

Preverita enaki različici Open MPI in SSH s ključem brez interaktivnega vprašanja. Profil je za Open MPI 4.1.x in Tailscale. Skripta ne nastavlja Windows/WSL omrežja ali požarnega zidu.

Na obeh napravah prevedita isto kodo in namestita program ter wrapper na **isto absolutno pot**. Spodnja pot je preverjena pri Lukovem prenosniku in desktopu, kjer je na obeh uporabnik `luka`. Če ima delavec drugega uporabnika, izberita skupno dosegljivo absolutno pot in jo nastavita s `PPR_BINARY` ter `PPR_LAUNCH_AGENT`.

```bash
ppr_runtime=/home/luka/.local/lib/gymmer-ppr
make -C PPR
mkdir -p "$ppr_runtime"
install -m 700 PPR/build/contrast_mpi "$ppr_runtime/contrast_mpi"
install -m 700 PPR/scripts/orted_no_gl.sh "$ppr_runtime/orted_no_gl.sh"
```

Delavec potrebuje C++ program, Open MPI in pri uporabi WSL obvoza wrapper. Python, vhodna slika in model YOLO so potrebni le na računalniku, ki zaganja obdelavo. Za namestitev izvorno kodo in Makefile prenesi na delavca ter prevedi tam. Binarnih datotek ne dodajamo v Git.

```bash
cp PPR/hosts.tailscale.example PPR/hosts.local
# V hosts.local zamenjaj ppr-worker s trenutnim naslovom/imenom delavca.
# Uporabnika in ključ za SSH nastavi v ~/.ssh/config.
```

Prvo vozlišče mora biti računalnik, ki zažene runner. Pri dveh računalnikih z dvema slotoma na vsakem profil `--map-by node --rank-by node` razporedi dva procesa na različni napravi. `--bind-to none` izklopi vezavo na jedra. Nadzorni in podatkovni promet potekata prek `tailscale0`; za privzeti omrežni izbor uporabi `PPR_INTERFACE=''`.

```bash
PPR_PYTHON=PPR/.venv/bin/python \
PPR_HWLOC_NO_GL=1 \
bash PPR/scripts/run_distributed.sh \
  PPR/hosts.local PPR/examples/input.png PPR/results/distributed.png 2
```

`PPR_HWLOC_NO_GL=1` nastavi `HWLOC_COMPONENTS=-gl` pred zagonom lokalnega `mpirun`, izvozi nastavitev aplikacijam z `-x` in uporabi `orted_no_gl.sh` za oddaljeni daemon. Wrapper mora biti izvršljiv na obeh vozliščih. Če tega obvoza ne potrebuješ, spremenljivko izpusti. Privzeti program je `$HOME/.local/lib/gymmer-ppr/contrast_mpi`, wrapper pa je v isti mapi. Pot je trajna; za razliko od `/tmp` je ponovni zagon ne izbriše.

Za meritve uporabi enako konfiguracijo:

```bash
PPR_PYTHON=PPR/.venv/bin/python \
PPR_HWLOC_NO_GL=1 \
bash PPR/scripts/run_distributed.sh \
  --benchmark PPR/hosts.local PPR/examples/input.png PPR/results/distributed.csv
```

Pri 2 procesih in višini 768 pričakujemo 384 vrstic na napravo; pri 4 procesih 192 vrstic na proces. Preverita imena v `ranks` in neprazno delo na obeh fizičnih napravah. Merilnik neodvisno preveri vse piksle; neuspešen benchmark ni dokaz pospeška. Izvedeni zagoni in omejitve so v `docs/VERIFICATION.md`.

## 6. Predaja

- **Luka:** jedro, porazdelitev, testi, navodila in preverjanje porazdeljenega zagona na dveh fizičnih računalnikih.
- **Srećko:** FastAPI kliče runner, nato popravljeno RGB sliko poda modelu; podrobnosti so v `docs/INTEGRATION.md`.
- **Azur:** za dokumentacijo uporabi dejanski JSON/CSV in posnetke; pripravljena navodila dopolni s preverjeno konfiguracijo in dogovorom o točkah.

## Pogodba slik in napake

Vhod za Python je fotografija, ki jo podpira Pillow. EXIF orientacija se popravi; vhod se pretvori v RGB (pri RGBA se alpha opusti). Izhod je brezizgubni PNG ali PPM. JPEG izhod bi spremenil izračunane vrednosti zaradi stiskanja, zato ga runner ne uporablja. Izhod se objavi šele po uspešnem zapisu. C++ jedro zavrne sliko, če velikost RGB rastra preseže `INT_MAX`, ker načrt uporablja klasične MPI klice s tipom `int` za število elementov.

Napake so na stderr in imajo neničelno izhodno kodo. Runner preveri časovno omejitev in prekine lastno lokalno procesno skupino ob prekoračitvi. Za programsko integracijo `correct_contrast` vrne slovar; napake javi z izjemo. Oddaljene MPI procese upravlja launcher; pri prisilnem prekinitvenem posegu preverita tudi oddaljeno vozlišče.

## Viri

- Končni načrt mikroskupine: `Gymmer_nacrt_clan1_finalno.pdf`, posredovan v pogovoru 23. 12. 2026.
- [Repozitorij Gymmer](https://github.com/zanemersic/Project-Assignment-Gymmer), pregled veje `main` 23. 12. 2026.
- [Open MPI: MPI_Bcast](https://docs.open-mpi.org/en/main/man-openmpi/man3/MPI_Bcast.3.html).
- [Open MPI: MPI_Gather](https://docs.open-mpi.org/en/main/man-openmpi/man3/MPI_Gather.3.html).
- [Open MPI: MPI_Gatherv](https://docs.open-mpi.org/en/main/man-openmpi/man3/MPI_Gatherv.3.html).
- [Open MPI: SSH](https://docs.open-mpi.org/en/main/launching-apps/ssh.html).
- Shranjena N03 `konfiguracija.txt`, različica 2 z dne 14. 12. 2026: primer vozlišč in omrežnega profila; ne dokaz zagona tega programa.

Implementacija in preverjanje sta pripravljena s pomočjo ChatGPT/Codex. Datoteke sodijo pod licenco obstoječega projekta; paket ne vključuje modelov, drugih komponent repozitorija ali namestitve MPI.
