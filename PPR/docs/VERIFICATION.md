# Preverjanje Lukove implementacije PPR

Datum: 23. december 2026. Vsebina sledi predloženemu končnemu načrtu: linearni kontrast RGB, celozaslonski MPI_Bcast in zbiranje vrstic pri procesu 0.

## Opravljeno

- Prevod C++17 z Open MPI 4.1.8: uspešen, brez opozoril pri `-Wall -Wextra -Wpedantic`.
- 21 funkcionalnih testov: vsi uspešni. Izpis se lahko shrani v ignorirani `results/local_tests.txt`; generirani dnevniki niso del vira v Git.
- Dejanski MPI zagoni z 1, 2 in 4 procesi, tudi pri višini, ki ni deljiva s številom procesov.
- Vsaka izhodna RGB komponenta je primerjana z neodvisno NumPy float32 referenco, vključno z omejitvijo in odrezom po formuli iz načrta.
- Dimenzije 1024 x 768: pri 4 procesih vsak obdela 192 vrstic; primer JSON-a je bil v izvornem dobavnem paketu v `results/example_4.json`.
- Pri 7 vrsticah uporabimo MPI_Gatherv; pri 2 vrsticah in 4 procesih prazni kosi pravilno sodelujejo.
- Preverjeni so vsi kanalski vhodi 0-255, faktorja 0 in 1, RGB/gray/RGBA, EXIF JPEG, PPM z binarnimi belinami, manjkajoč/truncated vhod, prevelike dimenzije, napaka zapisovanja in časovna omejitev.
- Shell skripta je preverjena z `bash -n`; generator ustvari demonstracijsko sliko brez zunanjih datotek.

## Lokalna meritev

Slika 1024 x 768, RGB, faktor 1.2. En ogrevalni zagon in pet merjenih zagonov na konfiguracijo. Vsak od 15 merjenih izhodov se ujema po vseh komponentah. Izvirni CSV je bil v dobavnem paketu v `results/local_verified.csv`; rezultati so v Git ignorirani.

| Procesi | Ponovitve | Mediana algoritma (s) | Mediana celotnega MPI klica (s) |
| ---: | ---: | ---: | ---: |
| 1 | 5 | 0.011554 | 0.362238 |
| 2 | 5 | 0.025028 | 0.559853 |
| 4 | 5 | 0.458161 | 1.522193 |

Meritve so iz enega izoliranega okolja z enim imenom vozlišča. Na tem vhodu več procesov ni hitrejših. Zapisane faze kažejo pomemben strošek komunikacije in zagona; rezultati niso napoved hitrosti na vajinih računalnikih ali prek Tailscale. MPI algoritem vključuje prenos, izračun, zbiranje in sinhronizacije. Celotni MPI klic vključuje tudi zagon/zaključek procesov in PPM I/O; Python meritev wall_seconds dodatno vsebuje pretvorbe slik.

## Okolje preverjanja

- Linux, lokalni procesi Open MPI 4.1.8.
- Compiler: g++ (Debian 14.2.0-19) 14.2.0.
- Prevod: `-O2 -std=c++17 -DOMPI_SKIP_MPICXX=1 -ffp-contract=off`.
- Lokalno preskušanje uporablja `--oversubscribe --bind-to none --mca pml ob1 --mca btl self,vader --mca osc pt2pt`.
- Pri končni meritvi je dodano `--mca btl_vader_single_copy_mechanism none`, ker to okolje ne dovoli CMA prenosa. Tako ni bilo opozoril o neuspešnem process_vm_readv. To je nastavitev lokalnega testnega okolja; skripta za vajin N03 uporablja omrežni profil iz shranjene konfiguracije.

## Preverjanje na dveh fizičnih računalnikih

Luka je 23. 12. 2026 posredoval izpise dejanskih zagonov te kode na prenosniku `LUKA` in desktopu `SapphireOS`, na obeh Open MPI 4.1.6. Spodnji podatki izhajajo iz teh izpisov; ne pomenijo neodvisnega ponovnega preverjanja vseh korakov.

Prvi benchmark prek relejne povezave Tailscale (DERP), slika 1024 x 768, RGB, faktor 1.2: vseh 15 merjenih zagonov ima `pixel_match=True`.

| Procesi | Ponovitve | Mediana algoritma (s) | Mediana celotnega MPI klica (s) |
| ---: | ---: | ---: | ---: |
| 1 | 5 | 0.001784140 | 1.043131252 |
| 2 | 5 | 3.411423406 | 4.835705156 |
| 4 | 5 | 19.668892670 | 21.255119310 |

Ta konfiguracija ne dosega pospeška. Izpis CSV je bil shranjen pri Luki v `results/desktop-benchmark.csv`; meritve niso priložene v Git. Pri 2 in 4 procesih CSV navaja obe imeni vozlišč.

Po vzpostavitvi neposredne povezave Tailscale je bil potreben obvoz zaznavanja GL v hwloc. Manjkajoči wrapper v `/tmp` je en zagon ustavil z izhodno kodo 127. Program in wrapper sta bila zato nameščena na obe napravi v `/home/luka/.local/lib/gymmer-ppr`.

En neposredni C++/MPI zagon s celotno sliko je nato uspel z `exit=0` in `status=ok`:

- 1024 x 768 RGB, 2.359.296 bajtov, 2 procesa;
- rang 0: `LUKA`, prva vrstica 0, 384 vrstic;
- rang 1: `SapphireOS`, prva vrstica 384, 384 vrstic;
- `MPI_Bcast` in `MPI_Gather`;
- `algorithm_seconds=1.012612038`, `broadcast_seconds=0.574330218`, `compute_seconds=0.001348709`, `gather_seconds=0.424261555`.

To je ena uspešna neposredna meritev C++ programa. Zadnji izpis sam ne vsebuje neodvisne primerjave pikslov. Neposredni benchmark za 1/2/4 procese in popravljeni shell profil nista potrjena s celotnim novim benchmarkom. Posamezne meritve ne primerjamo s starejšimi medianami kot dokaz pospeška. Za ponovno preverjanje uporabi dokumentirani profil in merilnik.

## Predaja za integracijo

**FastAPI/YOLO povezava je Srećkova naloga.** Ta modul poda C++ jedro, Python runner, CLI, porazdeljeni profil in opis pogodbe. Končna točka ni implementirana v tem modulu. Pot FastAPI -> Python -> MPI -> YOLO še ni preverjena kot celota. Ob integraciji je treba nastaviti isti profil kot pri uspešnem MPI zagonu in se izogniti ponovnemu nenadzorovanemu kontrastnemu filtru CLAHE.

## Prenosljivost izbire OSC

Zagonski profil in predobjavni testi ne zahtevajo komponente `osc/pt2pt`. Prvotni lokalni preizkus v pripravljalnem okolju jo je izbral izrecno; pri Lukovem poznejšem zagonu ta komponenta ni bila na voljo in je MPI_Init zato odpovedal. Izbira OSC je sedaj prepuščena namestitvi MPI. Izpis tega neuspešnega preverjanja ni dokaz napake v izračunu kontrasta, prav tako ni uspešno opravljen test.
