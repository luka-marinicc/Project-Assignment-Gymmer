// Gymmer PPR - 2. član: C++ / MPI jedro za popravljanje kontrasta.
// Pogodba načrta: celo RGB sliko pošljemo z MPI_Bcast; vsak rang
// popravi svoj neprekinjen razpon vrstic. Rang 0 zbere rezultat.
#include <mpi.h>

#include <algorithm>
#include <array>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cctype>
#include <climits>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <system_error>
#include <vector>

namespace fs = std::filesystem;

namespace {
struct Options {
    fs::path input;
    fs::path output;
    float factor = 1.2f;
    bool help = false;
};

struct Image {
    int width = 0;
    int height = 0;
    std::vector<unsigned char> pixels;
};

struct Rows {
    int begin;
    int count;
};

Rows rows_for_rank(int height, int processes, int rank) {
    const int base = height / processes;
    const int remainder = height % processes;
    return {rank * base + std::min(rank, remainder),
            base + (rank < remainder ? 1 : 0)};
}

int checked_image_size(int width, int height) {
    if (width <= 0 || height <= 0) {
        throw std::runtime_error("Image width and height must be positive.");
    }
    const auto bytes = static_cast<std::uint64_t>(width) * height * 3;
    if (bytes > INT_MAX) {
        throw std::runtime_error("RGB image exceeds the MPI int-count limit.");
    }
    return static_cast<int>(bytes);
}

Options parse_options(int argc, char** argv) {
    Options result;
    for (int i = 1; i < argc; ++i) {
        const std::string option = argv[i];
        if (option == "--help" || option == "-h") {
            result.help = true;
            return result;
        }
        if (option != "--input" && option != "--output" && option != "--factor") {
            throw std::runtime_error("Unknown option: " + option);
        }
        if (++i == argc) {
            throw std::runtime_error("Missing value for " + option);
        }
        if (option == "--input") {
            result.input = argv[i];
        } else if (option == "--output") {
            result.output = argv[i];
        } else {
            const std::string value = argv[i];
            std::size_t parsed = 0;
            result.factor = std::stof(value, &parsed);
            if (parsed != value.size() || !std::isfinite(result.factor)
                || result.factor < 0.0f) {
                throw std::runtime_error("Factor must be a finite nonnegative float.");
            }
        }
    }
    if (result.input.empty() || result.output.empty()) {
        throw std::runtime_error("Both --input and --output are required.");
    }
    if (fs::weakly_canonical(result.input) == fs::weakly_canonical(result.output)) {
        throw std::runtime_error("Input and output must be different files.");
    }
    return result;
}

// Tokeniziramo le glavo. Po maxval preberemo en separator (ali CRLF),
// saj je lahko prvi bajt slike tudi presledek, nova vrstica ali znak '#'.
std::string header_token(std::istream& stream) {
    for (;;) {
        const int c = stream.peek();
        if (c == std::char_traits<char>::eof()) {
            throw std::runtime_error("Incomplete PPM header.");
        }
        if (std::isspace(static_cast<unsigned char>(c))) {
            stream.get();
        } else if (c == '#') {
            stream.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
        } else {
            break;
        }
    }
    std::string token;
    while (stream.good()) {
        const int c = stream.peek();
        if (c == std::char_traits<char>::eof() || c == '#'
            || std::isspace(static_cast<unsigned char>(c))) {
            break;
        }
        token.push_back(static_cast<char>(stream.get()));
        if (token.size() > 32) {
            throw std::runtime_error("PPM header token is too long.");
        }
    }
    return token;
}

int positive_integer(const std::string& value) {
    int number = 0;
    const auto parsed = std::from_chars(value.data(), value.data() + value.size(), number);
    if (parsed.ec != std::errc{} || parsed.ptr != value.data() + value.size()
        || number <= 0) {
        throw std::runtime_error("Invalid positive integer in PPM header.");
    }
    return number;
}

Image read_ppm(const fs::path& path) {
    std::ifstream stream(path, std::ios::binary);
    if (!stream) {
        throw std::runtime_error("Cannot open input PPM: " + path.string());
    }
    if (header_token(stream) != "P6") {
        throw std::runtime_error("The C++ core accepts binary RGB PPM P6 only.");
    }
    Image image;
    image.width = positive_integer(header_token(stream));
    image.height = positive_integer(header_token(stream));
    if (positive_integer(header_token(stream)) != 255) {
        throw std::runtime_error("PPM maxval must be 255 (8-bit RGB).");
    }
    const int bytes = checked_image_size(image.width, image.height);
    const int separator = stream.get();
    if (separator == std::char_traits<char>::eof()
        || !std::isspace(static_cast<unsigned char>(separator))) {
        throw std::runtime_error("Missing PPM raster separator.");
    }
    auto begin = stream.tellg();
    if (begin < 0) {
        throw std::runtime_error("Cannot read PPM raster offset.");
    }
    stream.seekg(0, std::ios::end);
    const auto end = stream.tellg();
    // CRLF sprejmemo le, če dodatni LF pripada glavi glede na dolžino
    // datoteke. S tem ohranimo tudi veljavno kombinacijo CR + prvi piksel LF.
    if (separator == '\r' && end - begin == static_cast<std::streamoff>(bytes) + 1) {
        stream.seekg(begin);
        if (stream.get() != '\n') {
            throw std::runtime_error("Invalid CRLF PPM header.");
        }
        begin = stream.tellg();
    }
    if (end < begin || end - begin != static_cast<std::streamoff>(bytes)) {
        throw std::runtime_error("PPM raster length does not match width * height * 3.");
    }
    stream.seekg(begin);
    image.pixels.resize(bytes);
    if (!stream.read(reinterpret_cast<char*>(image.pixels.data()), bytes)) {
        throw std::runtime_error("Could not read the full RGB raster.");
    }
    return image;
}

void write_ppm(const fs::path& path, const Image& image) {
    // Pišemo v isto mapo in končni rezultat objavimo šele po uspešnem zapisu.
    const auto stamp = std::chrono::steady_clock::now().time_since_epoch().count();
    const fs::path temporary = path.string() + ".tmp-" + std::to_string(stamp);
    try {
        {
            std::ofstream stream(temporary, std::ios::binary | std::ios::trunc);
            if (!stream) {
                throw std::runtime_error("Cannot open output PPM: " + path.string());
            }
            stream << "P6\n" << image.width << ' ' << image.height << "\n255\n";
            stream.write(reinterpret_cast<const char*>(image.pixels.data()),
                         static_cast<std::streamsize>(image.pixels.size()));
            stream.close();
            if (!stream) {
                throw std::runtime_error("Writing the output PPM failed.");
            }
        }
        fs::rename(temporary, path);
    } catch (...) {
        std::error_code ignored;
        fs::remove(temporary, ignored);
        throw;
    }
}

std::string json_string(const std::string& input) {
    std::string result = "\"";
    constexpr char digits[] = "0123456789abcdef";
    for (const unsigned char c : input) {
        if (c == '"' || c == '\\') {
            result += '\\';
            result += static_cast<char>(c);
        } else if (c < 0x20) {
            result += "\\u00";
            result += digits[c >> 4];
            result += digits[c & 15];
        } else {
            result += static_cast<char>(c);
        }
    }
    return result + '"';
}

int run(int argc, char** argv, int rank, int processes) {
    Options options;
    Image image;
    int status = 0; // 0 = delo, 1 = napaka, 2 = pomoč.
    double read_seconds = 0.0;
    if (rank == 0) {
        try {
            options = parse_options(argc, argv);
            if (options.help) {
                std::cout << "Usage: contrast_mpi --input RGB.ppm --output corrected.ppm "
                             "[--factor 1.2]\n";
                status = 2;
            } else {
                const double start = MPI_Wtime();
                image = read_ppm(options.input);
                read_seconds = MPI_Wtime() - start;
            }
        } catch (const std::exception& error) {
            std::cerr << "PPR: " << error.what() << '\n';
            status = 1;
        }
    }
    MPI_Bcast(&status, 1, MPI_INT, 0, MPI_COMM_WORLD);
    if (status != 0) {
        return status == 2 ? 0 : 2;
    }

    std::array<int, 2> dimensions{image.width, image.height};
    MPI_Bcast(dimensions.data(), 2, MPI_INT, 0, MPI_COMM_WORLD);
    MPI_Bcast(&options.factor, 1, MPI_FLOAT, 0, MPI_COMM_WORLD);
    image.width = dimensions[0];
    image.height = dimensions[1];
    const int bytes = checked_image_size(image.width, image.height);
    if (rank != 0) {
        image.pixels.resize(bytes);
    }

    const Rows own = rows_for_rank(image.height, processes, rank);
    const int row_bytes = image.width * 3;
    const int local_bytes = own.count * row_bytes;
    const int first_byte = own.begin * row_bytes;
    std::vector<unsigned char> corrected(local_bytes);
    std::vector<int> counts(processes), offsets(processes);
    for (int r = 0; r < processes; ++r) {
        const Rows part = rows_for_rank(image.height, processes, r);
        counts[r] = part.count * row_bytes;
        offsets[r] = part.begin * row_bytes;
    }
    const bool equal_parts = image.height % processes == 0;

    MPI_Barrier(MPI_COMM_WORLD);
    const double algorithm_start = MPI_Wtime();
    double stage_start = algorithm_start;

    // Vsi rangi dobijo CELO sliko z enim kolektivnim klicem - po načrtu PN1.
    MPI_Bcast(image.pixels.data(), bytes, MPI_UNSIGNED_CHAR, 0, MPI_COMM_WORLD);
    const double broadcast_seconds = MPI_Wtime() - stage_start;

    MPI_Barrier(MPI_COMM_WORLD);
    stage_start = MPI_Wtime();
    for (int i = 0; i < local_bytes; ++i) {
        // Float in odrez decimalnega dela sta enaka kot v končnem načrtu.
        const float value = (image.pixels[first_byte + i] - 128) * options.factor + 128;
        corrected[i] = static_cast<unsigned char>(std::clamp(value, 0.0f, 255.0f));
    }
    const double compute_seconds = MPI_Wtime() - stage_start;

    MPI_Barrier(MPI_COMM_WORLD);
    stage_start = MPI_Wtime();
    if (equal_parts) {
        MPI_Gather(corrected.data(), local_bytes, MPI_UNSIGNED_CHAR,
                   image.pixels.data(), local_bytes, MPI_UNSIGNED_CHAR,
                   0, MPI_COMM_WORLD);
    } else {
        // Preostale vrstice ohranimo tudi za slike višine npr. 767 ali 769.
        MPI_Gatherv(corrected.data(), local_bytes, MPI_UNSIGNED_CHAR,
                    image.pixels.data(), counts.data(), offsets.data(),
                    MPI_UNSIGNED_CHAR, 0, MPI_COMM_WORLD);
    }
    const double gather_seconds = MPI_Wtime() - stage_start;
    MPI_Barrier(MPI_COMM_WORLD);
    const double algorithm_seconds = MPI_Wtime() - algorithm_start;

    const std::array<double, 4> local_times{
        broadcast_seconds, compute_seconds, gather_seconds, algorithm_seconds};
    std::array<double, 4> maximum_times{};
    MPI_Reduce(local_times.data(), maximum_times.data(), 4, MPI_DOUBLE,
               MPI_MAX, 0, MPI_COMM_WORLD);

    std::array<char, MPI_MAX_PROCESSOR_NAME> hostname{};
    int hostname_length = 0;
    MPI_Get_processor_name(hostname.data(), &hostname_length);
    std::vector<char> hostnames(static_cast<std::size_t>(processes) * MPI_MAX_PROCESSOR_NAME);
    MPI_Gather(hostname.data(), MPI_MAX_PROCESSOR_NAME, MPI_CHAR,
               hostnames.data(), MPI_MAX_PROCESSOR_NAME, MPI_CHAR, 0, MPI_COMM_WORLD);
    const std::array<int, 3> local_info{own.begin, own.count, local_bytes};
    std::vector<int> all_info(static_cast<std::size_t>(processes) * 3);
    MPI_Gather(local_info.data(), 3, MPI_INT, all_info.data(), 3, MPI_INT,
               0, MPI_COMM_WORLD);
    std::vector<double> all_compute_times(processes);
    MPI_Gather(&compute_seconds, 1, MPI_DOUBLE, all_compute_times.data(),
               1, MPI_DOUBLE, 0, MPI_COMM_WORLD);

    double write_seconds = 0.0;
    if (rank == 0) {
        try {
            const double start = MPI_Wtime();
            write_ppm(options.output, image);
            write_seconds = MPI_Wtime() - start;
        } catch (const std::exception& error) {
            std::cerr << "PPR: " << error.what() << '\n';
            status = 1;
        }
    }
    MPI_Bcast(&status, 1, MPI_INT, 0, MPI_COMM_WORLD);
    if (status != 0) {
        return 2;
    }

    if (rank == 0) {
        std::cout << std::setprecision(10)
                  << "{\"status\":\"ok\",\"protocol_version\":1,\"width\":" << image.width
                  << ",\"height\":" << image.height << ",\"channels\":3,\"bytes\":" << bytes
                  << ",\"processes\":" << processes << ",\"factor\":" << options.factor
                  << ",\"pivot\":128,\"broadcast\":\"MPI_Bcast\",\"gather\":"
                  << json_string(equal_parts ? "MPI_Gather" : "MPI_Gatherv")
                  << ",\"timing\":{\"read_seconds\":" << read_seconds
                  << ",\"broadcast_seconds\":" << maximum_times[0]
                  << ",\"compute_seconds\":" << maximum_times[1]
                  << ",\"gather_seconds\":" << maximum_times[2]
                  << ",\"algorithm_seconds\":" << maximum_times[3]
                  << ",\"write_seconds\":" << write_seconds << "},\"ranks\":[";
        for (int r = 0; r < processes; ++r) {
            if (r != 0) {
                std::cout << ',';
            }
            const auto offset = static_cast<std::size_t>(r) * MPI_MAX_PROCESSOR_NAME;
            const std::string name(hostnames.data() + offset);
            std::cout << "{\"rank\":" << r << ",\"host\":" << json_string(name)
                      << ",\"first_row\":" << all_info[3 * r]
                      << ",\"rows\":" << all_info[3 * r + 1]
                      << ",\"bytes\":" << all_info[3 * r + 2]
                      << ",\"compute_seconds\":" << all_compute_times[r] << '}';
        }
        std::cout << "]}\n";
        if (!std::cout) {
            throw std::runtime_error("Writing JSON metadata to stdout failed.");
        }
    }
    return 0;
}
} // namespace

int main(int argc, char** argv) {
    if (MPI_Init(&argc, &argv) != MPI_SUCCESS) {
        return 3;
    }
    int rank = 0, processes = 0;
    MPI_Comm_rank(MPI_COMM_WORLD, &rank);
    MPI_Comm_size(MPI_COMM_WORLD, &processes);
    int result = 3;
    try {
        result = run(argc, argv, rank, processes);
    } catch (const std::exception& error) {
        std::cerr << "PPR rank " << rank << ": " << error.what() << '\n';
        // Nepričakovana napaka (npr. premalo pomnilnika) ne sme pustiti
        // ostalih procesov v čakajočem kolektivnem klicu.
        MPI_Abort(MPI_COMM_WORLD, 3);
        return 3;
    }
    MPI_Finalize();
    return result;
}
