using System;

public enum PartnerStatus
{
    OnTarget,
    Ahead,
    Behind
}

/// <summary>
/// Compares a workout with a partner that runs at a constant target pace.
/// It stores no progress, so a new or reset workout also resets the partner.
/// </summary>
public class VirtualPartner
{
    private const double OnTargetTolerance = 5; // metres, the accuracy that GPS requests

    private readonly IWorkoutProgress workout;
    private readonly double targetPace;
    private readonly double targetDistance;

    /// <param name="targetPace">Decimal minutes per kilometre: 5.5 means 5:30 min/km.</param>
    /// <param name="targetDistance">Workout distance in metres.</param>
    public VirtualPartner(IWorkoutProgress workout, double targetPace, double targetDistance)
    {
        this.workout = workout ?? throw new ArgumentNullException(nameof(workout));
        this.targetPace = RequirePositive(targetPace, nameof(targetPace));
        this.targetDistance = RequirePositive(targetDistance, nameof(targetDistance));
    }

    /// <summary>Metres the partner has covered, never more than the target distance.</summary>
    public double DistanceMetres => Math.Min(workout.ElapsedSeconds / 60 / targetPace * 1000, targetDistance);

    public double TargetDistanceMetres => targetDistance;

    public double SpeedMetresPerSecond => 1000 / (targetPace * 60);

    public bool HasFinished => DistanceMetres >= targetDistance;

    /// <summary>Partner distance minus user distance. Positive when the user is behind, negative when ahead.</summary>
    public double DifferenceMetres => DistanceMetres - workout.DistanceMetres;

    /// <summary>The user's position relative to the partner.</summary>
    public PartnerStatus UserStatus
    {
        get
        {
            double difference = DifferenceMetres;
            if (Math.Abs(difference) <= OnTargetTolerance)
            {
                return PartnerStatus.OnTarget;
            }

            return difference > 0 ? PartnerStatus.Behind : PartnerStatus.Ahead;
        }
    }

    private static double RequirePositive(double value, string name)
    {
        return value > 0 && !double.IsInfinity(value)
            ? value
            : throw new ArgumentOutOfRangeException(name, value, "Must be a positive, finite number.");
    }
}
