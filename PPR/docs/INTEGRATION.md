# Pogodba za povezavo s FastAPI - 3. član

## Vhod in izhod

Program `image_runner.py` sprejme običajno fotografijo in shrani popravljeni PNG. Vsa obdelava kontrasta se opravi v C++/MPI. Python izvede le dekodiranje, popravek orientacije EXIF, pretvorbo v RGB, zagon in brezizgubni zapis.

```bash
python3 PPR/image_runner.py \
    --input /absolute/path/upload.jpg \
    --output /absolute/path/corrected.png \
    --processes 4 \
    --binary /home/luka/.local/lib/gymmer-ppr/contrast_mpi \
    --hostfile /absolute/path/hosts
```

Zgornji CLI je osnovni primer vmesnika. Pri porazdeljenem zagonu uporabi nabor `--mpi-arg` iz `scripts/run_distributed.sh`, vključno z obvozom hwloc, če ga WSL potrebuje. Število procesov, seznam vozlišč in omrežne argumente določi strežnik. Vozlišča potrebujejo program na isti absolutni poti. Prvo vozlišče v hostfile naj bo strežnik/računalnik, ki hrani začasno sliko, saj ta postane rang 0.

Uspeh: izhodna koda 0, PNG na dogovorjeni poti, en JSON dokument na stdout. Napaka: neničelna koda in opis na stderr. CLI `--metadata` lahko isti JSON dodatno shrani v datoteko. Vsak zahtevek potrebuje svojo začasno mapo.

Če je koren projekta na poti Python modulov, je mogoč tudi neposredni klic:

```python
from PPR.image_runner import correct_contrast

metrics = correct_contrast(
    input_path,
    corrected_path,
    processes=4,
    binary="/home/luka/.local/lib/gymmer-ppr/contrast_mpi",
    hostfile=hosts_path,
    mpi_args=launcher_arguments,  # strežniška konfiguracija iz run_distributed.sh
    timeout=120,
)
```

Za konfiguracijo WSL, ki je zahtevala obvoz GL, mora okolje procesa FastAPI vsebovati `HWLOC_COMPONENTS=-gl` že pred zagonom `mpirun`. Sama funkcija ne bere nastavitev `PPR_HWLOC_NO_GL` in `PPR_BINARY` iz shell skripte: pot programa in argumente nastavi izrecno. V `launcher_arguments` dodaj tudi `-x HWLOC_COMPONENTS` in `--mca orte_launch_agent /home/luka/.local/lib/gymmer-ppr/orted_no_gl.sh`. Wrapper namesti na isto absolutno pot na vseh vozliščih. Vsi ti argumenti so strežniška konfiguracija, ne vrednosti iz HTTP zahtevka.

Lukov zadnji neposredni MPI zagon na prenosniku in desktopu je uspel. Novi shell profil, Python runner in FastAPI/YOLO je treba ob integraciji še preveriti kot celoto. Poročilo ločuje ta preverjanja.

Pri asinhroni končni točki uporabi izvajanje blokirajočega opravila zunaj dogodkovne zanke (npr. `await asyncio.to_thread(...)`) in nadzorovano število hkratnih MPI opravil. Privzeti timeout velja za zagon MPI; za celoten HTTP zahtevek določi ustrezno omejitev.

## Povezava z obstoječim ORV

Pregledana `ORV/main.py` kliče `process_image` iz `ORV/process.py`, ta pa že uporabi filter CLAHE v prostoru LAB. To ni ista operacija kot točkovna formula iz končnega načrta.

Za novo pot naj rezultat MPI doseže YOLO brez ponovnega nekontroliranega klica tega kontrastnega filtra. Primer poteka:

1. FastAPI shrani fotografijo v svojo začasno mapo.
2. Runner pripravi RGB in MPI popravi kontrast.
3. Model prejme obdelano sliko. Če uporabiš `cv2.imread`, ta vrne BGR, kar ustreza dosedanji poti `process_image` -> YOLO.
4. Rezultat prepoznavanja vrneš obstoječemu odjemalcu; začasne datoteke počistiš.

Že obdelano sliko lahko podaš neposredno v `model.predict(source=image)`, ali prilagodiš obstoječi funkciji napovedovanja z izrecnim parametrom za vnaprej obdelano sliko. O obstoječem pomanjševanju in glajenju odloči ob integraciji; zgolj ponovni klic celotnega `process_image` bi dodal še drugi kontrastni postopek. Paket tega dela ORV ne spreminja.

Program ne ocenjuje uspešnosti modela YOLO. Pravilnost MPI dokazuje identičnost vsake RGB komponente z določeno formulo. Vpliv na prepoznavanje se po potrebi ločeno preveri ob integraciji.

## JSON, ki ga dobi povezovalni del

Ključi: `status`, `protocol_version`, `width`, `height`, `channels`, `bytes`, `processes`, `factor`, `pivot`, `broadcast`, `gather`, `timing`, `ranks`, `runner_timing`, `input`, `output`. Vsak element `ranks` vsebuje `rank`, `host`, `first_row`, `rows`, `bytes`, `compute_seconds`.

Ko procesov ni mogoče zagnati ali katerikoli MPI proces ne more sodelovati, se rezultat ne obravnava kot uspeh in popravljena slika se ne objavi. Prijavljenemu uporabniku prikaži uporaben opis napake; podrobne poti, vozlišča in sistemski dnevniki so namenjeni razvojnemu dnevniku.
