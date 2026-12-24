#include <mpi.h>

#include <algorithm>
#include <cctype>
#include <cstddef>
#include <cstdint>
#include <exception>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

struct Image {
    int width = 0;
    int height = 0;
    std::vector<std::uint8_t> pixels;  // interleaved RGB, row by row
};

// Reads a positive header number, skipping whitespace and '#' comments.
int readHeaderValue(std::istream& in, const std::string& path, const std::string& name) {
    while ((in >> std::ws) && in.peek() == '#') {
        in.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    }
    int value = 0;
    if (!(in >> value) || value <= 0) {
        throw std::runtime_error("invalid PPM " + name + ": " + path);
    }
    return value;
}

Image readPpm(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) {
        throw std::runtime_error("cannot open input file: " + path);
    }

    char magic[2] = {};
    if (!in.read(magic, 2) || magic[0] != 'P' || magic[1] != '6') {
        throw std::runtime_error("not a P6 PPM file: " + path);
    }

    Image image;
    image.width = readHeaderValue(in, path, "width");
    image.height = readHeaderValue(in, path, "height");
    if (readHeaderValue(in, path, "maximum value") != 255) {
        throw std::runtime_error("only 8-bit PPM (maximum value 255) is supported: " + path);
    }
    // Exactly one whitespace byte separates the header from the pixel data.
    if (!std::isspace(in.get())) {
        throw std::runtime_error("invalid PPM header: " + path);
    }

    // Check the file size first so a bad header cannot cause a huge allocation.
    const std::streamoff start = in.tellg();
    in.seekg(0, std::ios::end);
    const std::streamoff available = in.tellg() - std::streampos(start);
    in.seekg(start);
    const std::uint64_t size = std::uint64_t{3} * image.width * image.height;
    if (!in || static_cast<std::uint64_t>(available) < size) {
        throw std::runtime_error("incomplete PPM pixel data: " + path);
    }

    image.pixels.resize(size);
    if (!in.read(reinterpret_cast<char*>(image.pixels.data()), size)) {
        throw std::runtime_error("cannot read PPM pixel data: " + path);
    }
    return image;
}

void writePpm(const std::string& path, const Image& image) {
    std::ofstream out(path, std::ios::binary);
    if (!out) {
        throw std::runtime_error("cannot open output file: " + path);
    }
    out << "P6\n" << image.width << ' ' << image.height << "\n255\n";
    out.write(reinterpret_cast<const char*>(image.pixels.data()), image.pixels.size());
    out.close();
    if (!out) {
        throw std::runtime_error("cannot write output file: " + path);
    }
}

// Rank 0 reads the image and sends all of it to every process.
// Returns false on every rank if the image could not be read.
// startTime is set just before the pixels are sent, so reading is not timed.
bool broadcastImage(const std::string& path, Image& image, int rank, double& startTime) {
    int size[2] = {0, 0};  // width and height; zeros tell the other ranks that reading failed
    if (rank == 0) {
        try {
            image = readPpm(path);
            // MPI counts are int.
            if (image.pixels.size() > static_cast<std::size_t>(std::numeric_limits<int>::max())) {
                throw std::runtime_error("image is too large: " + path);
            }
            size[0] = image.width;
            size[1] = image.height;
        } catch (const std::exception& error) {
            std::cerr << "Error: " << error.what() << '\n';
        }
    }

    MPI_Bcast(size, 2, MPI_INT, 0, MPI_COMM_WORLD);
    if (size[0] == 0) {
        return false;
    }
    image.width = size[0];
    image.height = size[1];
    image.pixels.resize(std::size_t{3} * image.width * image.height);

    startTime = MPI_Wtime();
    MPI_Bcast(image.pixels.data(), static_cast<int>(image.pixels.size()), MPI_UNSIGNED_CHAR, 0,
              MPI_COMM_WORLD);
    return true;
}

// Every process corrects its own rows; rank 0 collects them back into the image.
// counts and offsets receive the part of each rank in bytes.
// Returns the name of the MPI call that collected the rows.
std::string correctContrast(Image& image, int rank, int processes, std::vector<int>& counts,
                            std::vector<int>& offsets) {
    const int rowSize = image.width * 3;
    const int baseRows = image.height / processes;
    const int extraRows = image.height % processes;

    // The first extraRows processes get one row more than the others.
    counts.resize(processes);
    offsets.resize(processes);
    int offset = 0;
    for (int r = 0; r < processes; r++) {
        counts[r] = (baseRows + (r < extraRows ? 1 : 0)) * rowSize;
        offsets[r] = offset;
        offset += counts[r];
    }

    const int count = counts[rank];
    std::vector<std::uint8_t> part(count);
    for (int i = 0; i < count; i++) {
        const float value = (image.pixels[offsets[rank] + i] - 128) * 1.2f + 128;
        part[i] = static_cast<std::uint8_t>(std::clamp(value, 0.0f, 255.0f));
    }

    if (extraRows == 0) {
        MPI_Gather(part.data(), count, MPI_UNSIGNED_CHAR, image.pixels.data(), count,
                   MPI_UNSIGNED_CHAR, 0, MPI_COMM_WORLD);
        return "MPI_Gather";
    }
    MPI_Gatherv(part.data(), count, MPI_UNSIGNED_CHAR, image.pixels.data(), counts.data(),
                offsets.data(), MPI_UNSIGNED_CHAR, 0, MPI_COMM_WORLD);
    return "MPI_Gatherv";
}

// Rank 0 receives the names of all computers, MPI_MAX_PROCESSOR_NAME characters per rank.
std::vector<char> gatherHosts(int rank, int processes) {
    char host[MPI_MAX_PROCESSOR_NAME] = {};
    int length = 0;
    MPI_Get_processor_name(host, &length);

    std::vector<char> hosts(rank == 0 ? std::size_t{MPI_MAX_PROCESSOR_NAME} * processes : 0);
    MPI_Gather(host, MPI_MAX_PROCESSOR_NAME, MPI_CHAR, hosts.data(), MPI_MAX_PROCESSOR_NAME,
               MPI_CHAR, 0, MPI_COMM_WORLD);
    return hosts;
}

void printMetadata(const Image& image, int processes, const std::string& gather,
                   double algorithmSeconds, const std::vector<char>& hosts,
                   const std::vector<int>& counts, const std::vector<int>& offsets) {
    const int rowSize = image.width * 3;
    std::cout << "{\"width\": " << image.width << ", \"height\": " << image.height
              << ", \"processes\": " << processes << ", \"gather\": \"" << gather
              << "\", \"timing\": {\"algorithm_seconds\": " << algorithmSeconds
              << "}, \"ranks\": [";
    for (int r = 0; r < processes; r++) {
        std::cout << (r > 0 ? ", " : "") << "{\"rank\": " << r << ", \"host\": \""
                  << &hosts[std::size_t{MPI_MAX_PROCESSOR_NAME} * r]
                  << "\", \"first_row\": " << offsets[r] / rowSize
                  << ", \"rows\": " << counts[r] / rowSize << '}';
    }
    std::cout << "]}\n";
}

int run(int argc, char* argv[], int rank, int processes) {
    if (argc != 3) {
        if (rank == 0) {
            std::cerr << "Usage: " << argv[0] << " <input.ppm> <output.ppm>\n";
        }
        return 1;
    }

    Image image;
    double startTime = 0;
    if (!broadcastImage(argv[1], image, rank, startTime)) {
        return 1;
    }
    std::vector<int> counts;
    std::vector<int> offsets;
    const std::string gather = correctContrast(image, rank, processes, counts, offsets);
    const double algorithmSeconds = MPI_Wtime() - startTime;

    const std::vector<char> hosts = gatherHosts(rank, processes);  // not timed

    if (rank == 0) {
        try {
            writePpm(argv[2], image);
            printMetadata(image, processes, gather, algorithmSeconds, hosts, counts, offsets);
        } catch (const std::exception& error) {
            // No communication follows, so the other ranks are not waiting for this one.
            std::cerr << "Error: " << error.what() << '\n';
            return 1;
        }
    }
    return 0;
}

int main(int argc, char* argv[]) {
    MPI_Init(&argc, &argv);
    int rank = 0;
    int processes = 1;
    MPI_Comm_rank(MPI_COMM_WORLD, &rank);
    MPI_Comm_size(MPI_COMM_WORLD, &processes);

    int status = 1;
    try {
        status = run(argc, argv, rank, processes);
    } catch (const std::exception& error) {
        // One rank failed on its own (e.g. out of memory): stop the others too.
        std::cerr << "Error on rank " << rank << ": " << error.what() << '\n';
        MPI_Abort(MPI_COMM_WORLD, 1);
    }

    MPI_Finalize();
    return status;
}
