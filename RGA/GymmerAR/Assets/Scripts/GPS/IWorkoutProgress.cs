/// <summary>What <see cref="VirtualPartner"/> needs from a free workout or a route workout.</summary>
public interface IWorkoutProgress
{
    double ElapsedSeconds { get; }

    /// <summary>The user's distance to compare with the partner.</summary>
    double DistanceMetres { get; }
}
